const axios = require('axios');
require('dotenv').config();
const playwrightMCP = require('./playwright-mcp');

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

// Free models to try in order (fallback strategy)
const FREE_MODELS = [
  'nex-agi/deepseek-v3.1-nex-n1:free',
  'meta-llama/llama-3.2-3b-instruct:free',
  'meta-llama/llama-3.1-8b-instruct:free',
  'qwen/qwen-2-7b-instruct:free',
  'google/gemma-2-9b-it:free'
];

const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || FREE_MODELS[0];

async function generateTestWithAI(description, url, context = '') {
  console.log('🤖 Generating test with AI using step-by-step MCP execution...');
  console.log('📝 User request:', description);
  
  if (!OPENROUTER_API_KEY) {
    throw new Error('OPENROUTER_API_KEY is not configured in .env file');
  }
  
  // Step 1: Navigate and analyze the page
  let recordedActions = [];
  
  try {
    console.log('\n🎭 Step 1: Navigating and analyzing page...');
    const pageData = await playwrightMCP.navigateAndAnalyze(url);
    console.log(`✅ Page loaded: ${pageData.title}`);
    console.log(`📊 Found ${pageData.elements.length} interactive elements\n`);
    
    // Step 2: Parse user's description into steps
    const steps = description.split(/\.\s+/).filter(s => s.trim());
    console.log(`📋 Parsed into ${steps.length} steps:\n`);
    steps.forEach((step, idx) => {
      console.log(`   ${idx + 1}. ${step}`);
    });
    console.log('');
    
    // Step 3: Execute each step on the live page using MCP
    console.log('🔄 Executing steps on live page with MCP...\n');
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const action = await playwrightMCP.executeStep(step, pageData.elements, pageData.snapshot);
      if (action) {
        recordedActions.push(action);
      }
      // Small delay between actions
      await playwrightMCP.callTool('browser_wait_for', { time: 1 });
      
      // Refresh snapshot after each action
      const newSnapshot = await playwrightMCP.callTool('browser_snapshot', {});
      pageData.snapshot = playwrightMCP.extractTextResult(newSnapshot);
      pageData.elements = playwrightMCP.parsePageSnapshot(pageData.snapshot);
    }
    
    console.log('\n✅ All steps executed successfully!');
    console.log(`📝 Recorded ${recordedActions.length} actions\n`);
    
    // Step 4: Generate test code from recorded actions
    const actionsDescription = recordedActions.map((action, idx) => {
      switch (action.type) {
        case 'fill':
          return `${idx + 1}. Fill field (ref: ${action.ref}) with value "${action.value}"`;
        case 'click':
          return `${idx + 1}. Click element "${action.text}" (ref: ${action.ref})`;
        case 'verify':
          return `${idx + 1}. Verify navigation - URL: ${action.url}, Title: ${action.title}`;
        default:
          return `${idx + 1}. ${action.type}`;
      }
    }).join('\n');
    
    const enhancedPrompt = `You are a Playwright test automation expert. Generate a complete, production-ready Playwright test in JavaScript.

Original User Request: ${description}
Target URL: ${url}

RECORDED ACTIONS FROM LIVE EXECUTION:
${actionsDescription}

Page Elements Available:
${pageData.elements.slice(0, 15).map((el, idx) => 
  `${idx + 1}. ${el.type.toUpperCase()}${el.text ? ` - "${el.text}"` : ''}${el.name ? ` (name: "${el.name}")` : ''} (ref: ${el.ref})`
).join('\n')}

Requirements:
1. Use @playwright/test syntax
2. Base the test on the RECORDED ACTIONS above - these are the exact actions that worked on the live page
3. Use getByRole, getByLabel, getByText, or getByPlaceholder for selectors based on element information
4. Include proper assertions based on the verification steps
5. Add page.waitForLoadState() and proper waits where needed
6. Add meaningful test description
7. Include error handling

Generate ONLY the complete JavaScript test code, no explanations.`;

  const prompt = enhancedPrompt;

  // Try models in order until one works
  const modelsToTry = process.env.OPENROUTER_MODEL ? [process.env.OPENROUTER_MODEL, ...FREE_MODELS] : FREE_MODELS;
  
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    console.log(`Trying model ${i + 1}/${modelsToTry.length}: ${model}`);
    
    try {
      const response = await axios.post(
        `${OPENROUTER_BASE_URL}/chat/completions`,
        {
          model: model,
          messages: [
            {
              role: 'system',
              content: 'You are a Playwright test automation expert. Generate clean, production-ready test code.'
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          temperature: 0.7,
          max_tokens: 2000
        },
        {
          headers: {
            'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'http://localhost:3000',
            'X-Title': 'QA Test Manager'
          }
        }
      );

      console.log(`✅ Success with model: ${model}`);
      const generatedCode = response.data.choices[0].message.content;
      
      // Extract code from markdown code blocks if present
      const codeMatch = generatedCode.match(/```(?:javascript|js)?\n([\s\S]*?)```/);
      const finalCode = codeMatch ? codeMatch[1].trim() : generatedCode.trim();
      console.log('✅ Test code generated successfully');
      
      // Cleanup: disconnect MCP
      await playwrightMCP.disconnect();
      console.log('🔒 MCP disconnected');
      
      return { 
        code: finalCode, 
        model: model,
        recordedActions: recordedActions.length 
      };
    } catch (error) {
      const is429 = error.response?.status === 429;
      const errorMsg = error.response?.data?.error?.message || error.message;
      
      console.log(`❌ Model ${model} failed: ${errorMsg}`);
      
      // If it's a rate limit and we have more models to try, continue
      if (is429 && i < modelsToTry.length - 1) {
        console.log('⏭️ Trying next model...');
        await new Promise(resolve => setTimeout(resolve, 1000)); // Wait 1 second before trying next
        continue;
      }
      
      // If this is the last model or not a rate limit error, throw
      if (i === modelsToTry.length - 1) {
        throw new Error(`All models failed. Last error: ${errorMsg}. Try again in a few minutes or check https://openrouter.ai/settings/integrations to add your own API keys.`);
      }
      
      throw error;
    }
  }
  } catch (mcpError) {
    // Cleanup on MCP error
    console.error('❌ MCP execution failed:', mcpError.message);
    await playwrightMCP.disconnect();
    console.log('🔒 MCP disconnected due to error');
    throw new Error(`Test generation failed: ${mcpError.message}`);
  }
}

async function fixTestCode(testCode, errorOutput, testFilePath = null) {
  console.log('🔧 Fixing test code with AI and Playwright MCP...');
  
  if (!OPENROUTER_API_KEY) {
    throw new Error('OPENROUTER_API_KEY is not configured in .env file');
  }
  
  // If we have a test file path, run it with MCP to get real execution data
  let executionResults = null;
  if (testFilePath) {
    console.log('🎭 Running test with Playwright MCP to capture real failures...');
    const fs = require('fs');
    const path = require('path');
    
    // Write test code to temp file if needed
    const actualPath = testFilePath.endsWith('.spec.js') ? testFilePath : 
                       path.join(__dirname, '../../tests', `temp-${Date.now()}.spec.js`);
    
    if (!fs.existsSync(actualPath)) {
      fs.writeFileSync(actualPath, testCode);
    }
    
    executionResults = await playwrightMCP.runTestAndCapture(actualPath);
    
    // Clean up temp file
    if (actualPath.includes('temp-')) {
      fs.unlinkSync(actualPath);
    }
  }
  
  const modelsToTry = process.env.OPENROUTER_MODEL ? [process.env.OPENROUTER_MODEL, ...FREE_MODELS] : FREE_MODELS;
  
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    console.log(`Trying model ${i + 1}/${modelsToTry.length}: ${model}`);
    
    try {
      let prompt = `You are a Playwright test automation expert. Fix the following Playwright test that is failing:

Test Code:
\`\`\`javascript
${testCode}
\`\`\`
`;

      if (executionResults) {
        prompt += `
LIVE EXECUTION RESULTS:
- Status: ${executionResults.success ? 'PASSED ✅' : 'FAILED ❌'}
- Errors: ${JSON.stringify(executionResults.errors, null, 2)}
- Execution Log: 
${executionResults.executionLog.join('\n')}
- Final Page State: ${executionResults.finalState ? `URL: ${executionResults.finalState.url}, Title: ${executionResults.finalState.title}` : 'N/A'}

Use this REAL execution data to fix the exact issues that occurred.
`;
      } else {
        prompt += `
Error Output:
\`\`\`
${errorOutput}
\`\`\`
`;
      }

      prompt += `
Common issues to fix:
1. Incorrect or outdated selectors
2. Timing issues (add proper waits)
3. Missing assertions
4. Page navigation issues
5. Element visibility problems

Provide the FIXED test code with:
- Updated selectors using best practices (data-testid, role, text)
- Proper wait conditions
- Improved error handling
- Comments explaining the fixes

Generate ONLY the fixed JavaScript code, no explanations.`;

      const response = await axios.post(
        `${OPENROUTER_BASE_URL}/chat/completions`,
        {
          model: model,
          messages: [
            {
              role: 'system',
              content: 'You are a Playwright test debugging expert. Fix broken tests with precision using real execution data.'
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          temperature: 0.3,
          max_tokens: 2000
        },
        {
          headers: {
            'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'http://localhost:3000',
            'X-Title': 'QA Test Manager'
          }
        }
      );

      console.log(`✅ Success with model: ${model}`);
      const fixedCode = response.data.choices[0].message.content;
      
      // Extract code from markdown code blocks if present
      const codeMatch = fixedCode.match(/```(?:javascript|js)?\n([\s\S]*?)```/);
      return { 
        code: codeMatch ? codeMatch[1].trim() : fixedCode.trim(), 
        model: model,
        executionResults: executionResults 
      };
    } catch (error) {
      const is429 = error.response?.status === 429;
      const errorMsg = error.response?.data?.error?.message || error.message;
      
      console.log(`❌ Model ${model} failed: ${errorMsg}`);
      
      if (is429 && i < modelsToTry.length - 1) {
        console.log('⏭️ Trying next model...');
        await new Promise(resolve => setTimeout(resolve, 1000));
        continue;
      }
      
      if (i === modelsToTry.length - 1) {
        throw new Error(`All models failed. Last error: ${errorMsg}`);
      }
      
      throw error;
    }
  }
}

async function healTest(testCode, context = '', testFilePath = null) {
  console.log('💊 Healing test with AI and Playwright MCP...');
  
  if (!OPENROUTER_API_KEY) {
    throw new Error('OPENROUTER_API_KEY is not configured in .env file');
  }
  
  // Run test with MCP to analyze actual behavior
  let executionResults = null;
  if (testFilePath) {
    console.log('🎭 Running test with Playwright MCP to analyze behavior...');
    const fs = require('fs');
    const path = require('path');
    
    const actualPath = testFilePath.endsWith('.spec.js') ? testFilePath : 
                       path.join(__dirname, '../../tests', `temp-heal-${Date.now()}.spec.js`);
    
    if (!fs.existsSync(actualPath)) {
      fs.writeFileSync(actualPath, testCode);
    }
    
    executionResults = await playwrightMCP.runTestAndCapture(actualPath);
    
    if (actualPath.includes('temp-')) {
      fs.unlinkSync(actualPath);
    }
  }
  
  const modelsToTry = process.env.OPENROUTER_MODEL ? [process.env.OPENROUTER_MODEL, ...FREE_MODELS] : FREE_MODELS;
  
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    console.log(`Trying model ${i + 1}/${modelsToTry.length}: ${model}`);
    
    try {
      let prompt = `You are a Playwright test maintenance expert. Analyze and heal the following test to make it more robust:

Test Code:
\`\`\`javascript
${testCode}
\`\`\`

${context ? `Context: ${context}\n` : ''}`;

      if (executionResults) {
        prompt += `
LIVE EXECUTION ANALYSIS:
- Current Status: ${executionResults.success ? 'PASSING ✅' : 'FAILING ❌'}
- Execution Log: 
${executionResults.executionLog.join('\n')}
- Final State: ${executionResults.finalState ? `URL: ${executionResults.finalState.url}, Title: ${executionResults.finalState.title}` : 'N/A'}
${executionResults.errors.length > 0 ? `- Issues Found: ${JSON.stringify(executionResults.errors, null, 2)}` : ''}

Use this REAL execution data to improve the test's reliability.
`;
      }

      prompt += `
Improvements to make:
1. Replace brittle selectors with more stable ones (data-testid, role, text)
2. Add proper wait conditions and timeout handling
3. Improve assertions with better error messages
4. Add error handling and retry logic
5. Make the test more maintainable and self-documenting
6. Add auto-healing capabilities where possible
7. Use fallback selectors for robustness

Generate the HEALED test code with comments explaining improvements.
Generate ONLY the JavaScript code, no additional explanations.`;

      const response = await axios.post(
        `${OPENROUTER_BASE_URL}/chat/completions`,
        {
          model: model,
          messages: [
            {
              role: 'system',
              content: 'You are a Playwright test maintenance expert. Improve test reliability and maintainability using real execution insights.'
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          temperature: 0.4,
          max_tokens: 2000
        },
        {
          headers: {
            'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'http://localhost:3000',
            'X-Title': 'QA Test Manager'
          }
        }
      );

      console.log(`✅ Success with model: ${model}`);
      const healedCode = response.data.choices[0].message.content;
      
      // Extract code from markdown code blocks if present
      const codeMatch = healedCode.match(/```(?:javascript|js)?\n([\s\S]*?)```/);
      return { 
        code: codeMatch ? codeMatch[1].trim() : healedCode.trim(), 
        model: model,
        executionResults: executionResults 
      };
    } catch (error) {
      const is429 = error.response?.status === 429;
      const errorMsg = error.response?.data?.error?.message || error.message;
      
      console.log(`❌ Model ${model} failed: ${errorMsg}`);
      
      if (is429 && i < modelsToTry.length - 1) {
        console.log('⏭️ Trying next model...');
        await new Promise(resolve => setTimeout(resolve, 1000));
        continue;
      }
      
      if (i === modelsToTry.length - 1) {
        throw new Error(`All models failed. Last error: ${errorMsg}`);
      }
      
      throw error;
    }
  }
}

module.exports = {
  generateTestWithAI,
  fixTestCode,
  healTest
};
