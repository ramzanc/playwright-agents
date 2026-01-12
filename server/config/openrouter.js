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
  console.log('🤖 Generating test with AI and Playwright MCP using tool calling...');
  console.log('📝 User request:', description);
  
  if (!OPENROUTER_API_KEY) {
    throw new Error('OPENROUTER_API_KEY is not configured in .env file');
  }
  
  let recordedActions = [];
  
  try {
    // Connect to MCP
    console.log('\n🎭 Connecting to Playwright MCP...');
    await playwrightMCP.connect();
    console.log('✅ MCP connected\n');
    
    // Define Playwright MCP tools for AI to use
    const tools = [
      {
        type: 'function',
        function: {
          name: 'browser_navigate',
          description: 'Navigate the browser to a specific URL',
          parameters: {
            type: 'object',
            properties: {
              url: {
                type: 'string',
                description: 'The URL to navigate to (e.g., https://example.com)'
              }
            },
            required: ['url']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'browser_snapshot',
          description: 'Get an accessibility snapshot of the current page showing all interactive elements with their refs (e.g., e5, e12)',
          parameters: {
            type: 'object',
            properties: {}
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'browser_click',
          description: 'Click an element on the page using its reference from the snapshot',
          parameters: {
            type: 'object',
            properties: {
              element: {
                type: 'string',
                description: 'Human-readable description of the element (e.g., "Login button", "Submit")'
              },
              ref: {
                type: 'string',
                description: 'Element reference from snapshot (e.g., e5, e12)'
              }
            },
            required: ['element', 'ref']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'browser_type',
          description: 'Type text into an input field',
          parameters: {
            type: 'object',
            properties: {
              element: {
                type: 'string',
                description: 'Human-readable description of the field (e.g., "Email field", "Password")'
              },
              ref: {
                type: 'string',
                description: 'Element reference from snapshot (e.g., e3, e4)'
              },
              text: {
                type: 'string',
                description: 'Text to type into the field'
              }
            },
            required: ['element', 'ref', 'text']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'browser_wait_for',
          description: 'Wait for a condition - either a specific amount of time or for text to appear',
          parameters: {
            type: 'object',
            properties: {
              time: {
                type: 'integer',
                description: 'Time to wait in seconds'
              },
              text: {
                type: 'string',
                description: 'Text to wait for to appear on the page'
              }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'browser_evaluate',
          description: 'Execute JavaScript in the page context (e.g., to get URL, title, or check page state)',
          parameters: {
            type: 'object',
            properties: {
              function: {
                type: 'string',
                description: 'JavaScript function as string (e.g., "() => document.title", "() => location.href")'
              }
            },
            required: ['function']
          }
        }
      }
    ];
    
    // Initial message to AI
    const messages = [
      {
        role: 'system',
        content: `You are a Playwright test automation expert with access to a live browser via MCP tools. 

WORKFLOW:
1. Navigate to the initial URL using browser_navigate
2. Get page snapshot using browser_snapshot to see all interactive elements
3. Use browser_click and browser_type to interact with elements by their refs from the snapshot
4. Use browser_wait_for to wait for conditions
5. Use browser_evaluate to verify page state
6. Continue until all user steps are complete

IMPORTANT:
- Always get a fresh snapshot after navigation or significant page changes
- Use element refs (e5, e12) from the snapshot for interactions
- Wait for elements/conditions between actions
- Record all successful actions for test generation`
      },
      {
        role: 'user',
        content: `Execute this test scenario step by step using the browser tools:\n\n${description}`
      }
    ];
    
    // Tool call loop - let AI decide what to do
    const maxIterations = 30;
    let iterationCount = 0;
    
    console.log('🔄 Starting AI-driven test execution...\n');
    
    while (iterationCount < maxIterations) {
      iterationCount++;
      console.log(`   Iteration ${iterationCount}/${maxIterations}`);
      
      try {
        const response = await axios.post(
          `${OPENROUTER_BASE_URL}/chat/completions`,
          {
            model: 'openai/gpt-5.2',
            messages,
            tools,
            temperature: 0.2,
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
        
        const aiMessage = response.data.choices[0].message;
        messages.push(aiMessage);
        
        // Check if AI wants to call tools
        if (aiMessage.tool_calls && aiMessage.tool_calls.length > 0) {
          console.log(`   🔧 AI requesting ${aiMessage.tool_calls.length} tool call(s)`);
          
          // Execute each tool call
          for (const toolCall of aiMessage.tool_calls) {
            const toolName = toolCall.function.name;
            let toolArgs = {};
            
            // Parse arguments safely
            try {
              const argsString = toolCall.function.arguments;
              if (argsString && argsString.trim() !== '' && argsString !== 'undefined') {
                toolArgs = JSON.parse(argsString);
              }
            } catch (parseError) {
              console.error(`      ❌ Failed to parse tool arguments: ${toolCall.function.arguments}`);
              console.error(`      Parse error: ${parseError.message}`);
              toolArgs = {};
            }
            
            console.log(`      - ${toolName}(${JSON.stringify(toolArgs).substring(0, 100)}...)`);
            
            try {
              let toolResultContent = '';
              
              // Call the actual MCP tool
              if (toolName === 'browser_navigate') {
                await playwrightMCP.callTool('browser_navigate', { url: toolArgs.url });
                toolResultContent = `Successfully navigated to ${toolArgs.url}`;
                recordedActions.push({ type: 'navigate', url: toolArgs.url });
                await playwrightMCP.callTool('browser_wait_for', { time: 2 });
              }
              else if (toolName === 'browser_snapshot') {
                const snapshotRes = await playwrightMCP.callTool('browser_snapshot', {});
                const snapshotText = playwrightMCP.extractTextResult(snapshotRes);
                // Parse snapshot to extract only essential info to avoid encoding issues
                const elements = playwrightMCP.parsePageSnapshot(snapshotText);
                const elementsList = elements.slice(0, 20).map(el => 
                  `- ${el.role} "${el.name}" [ref: ${el.ref}]`
                ).join('\n');
                toolResultContent = `Found ${elements.length} interactive elements. First 20:\n${elementsList}`;
              }
              else if (toolName === 'browser_click') {
                await playwrightMCP.callTool('browser_click', {
                  element: toolArgs.element,
                  ref: toolArgs.ref
                });
                toolResultContent = `Successfully clicked "${toolArgs.element}" (ref: ${toolArgs.ref})`;
                recordedActions.push({ type: 'click', ref: toolArgs.ref, text: toolArgs.element });
                await playwrightMCP.callTool('browser_wait_for', { time: 1 });
              }
              else if (toolName === 'browser_type') {
                await playwrightMCP.callTool('browser_type', {
                  element: toolArgs.element,
                  ref: toolArgs.ref,
                  text: toolArgs.text
                });
                const displayValue = toolArgs.element?.toLowerCase().includes('password') ? '***' : toolArgs.text;
                toolResultContent = `Successfully typed "${displayValue}" into "${toolArgs.element}" (ref: ${toolArgs.ref})`;
                recordedActions.push({ type: 'fill', ref: toolArgs.ref, value: displayValue, field: toolArgs.element });
              }
              else if (toolName === 'browser_wait_for') {
                await playwrightMCP.callTool('browser_wait_for', toolArgs);
                if (toolArgs.text) {
                  toolResultContent = `Successfully waited for text: "${toolArgs.text}"`;
                  recordedActions.push({ type: 'waitForText', text: toolArgs.text });
                } else {
                  toolResultContent = `Successfully waited for ${toolArgs.time} seconds`;
                  recordedActions.push({ type: 'wait', duration: toolArgs.time * 1000 });
                }
              }
              else if (toolName === 'browser_evaluate') {
                const evalRes = await playwrightMCP.callTool('browser_evaluate', {
                  function: toolArgs.function
                });
                const evalResult = playwrightMCP.extractTextResult(evalRes);
                toolResultContent = `Evaluation result: ${evalResult}`;
                recordedActions.push({ type: 'evaluate', function: toolArgs.function, result: evalResult });
              }
              else {
                toolResultContent = 'Error: Unknown tool';
              }
              
              // Send tool result back to AI as plain string
              messages.push({
                role: 'tool',
                tool_call_id: toolCall.id,
                content: toolResultContent
              });
              
            } catch (toolError) {
              console.error(`      ❌ Tool execution failed: ${toolError.message}`);
              messages.push({
                role: 'tool',
                tool_call_id: toolCall.id,
                content: `Error: ${toolError.message}`
              });
            }
          }
        } else {
          // AI is done with tool calls
          console.log('   ✅ AI completed all actions\n');
          break;
        }
      } catch (apiError) {
        console.error(`   ❌ API request failed: ${apiError.message}`);
        if (apiError.response?.data) {
          console.error(`   Error details:`, JSON.stringify(apiError.response.data, null, 2));
        }
        throw apiError;
      }
    }
    
    if (iterationCount >= maxIterations) {
      console.warn('⚠️ Maximum iterations reached');
    }
    
    console.log(`📝 Recorded ${recordedActions.length} actions\n`);
    
    // Now ask AI to generate the test code
    const actionsDescription = recordedActions.map((action, idx) => {
      switch (action.type) {
        case 'fill':
          return `${idx + 1}. Fill "${action.field}" with "${action.value}"`;
        case 'click':
          return `${idx + 1}. Click "${action.text}"`;
        case 'navigate':
          return `${idx + 1}. Navigate to ${action.url}`;
        case 'wait':
          return `${idx + 1}. Wait ${action.duration}ms`;
        case 'waitForText':
          return `${idx + 1}. Wait for text: "${action.text}"`;
        case 'evaluate':
          return `${idx + 1}. Evaluate: ${action.function} → ${action.result}`;
        default:
          return `${idx + 1}. ${action.type}`;
      }
    }).join('\n');
    
    const codeGenPrompt = `Based on the actions you just performed, generate a complete Playwright test file.

RECORDED ACTIONS:
${actionsDescription}

REQUIREMENTS:
1. Use @playwright/test syntax
2. Follow these hard rules: NO page.waitForTimeout, NO page.waitForLoadState('networkidle')
3. Use only auto-waiting locators: getByRole, getByLabel, getByText, getByPlaceholder
4. Use page.waitForSelector() for waiting, NOT timeouts
5. Add proper expect() assertions
6. Make it production-ready and maintainable
7. Add a descriptive test name

Generate ONLY the complete JavaScript test code, no explanations.`;
    
    messages.push({
      role: 'user',
      content: codeGenPrompt
    });
    
    const codeGenResponse = await axios.post(
      `${OPENROUTER_BASE_URL}/chat/completions`,
      {
        model: 'openai/gpt-5.2',
        messages,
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
    
    const generatedCode = codeGenResponse.data.choices[0].message.content;
    const codeMatch = generatedCode.match(/```(?:javascript|js)?\n([\s\S]*?)```/);
    const finalCode = codeMatch ? codeMatch[1].trim() : generatedCode.trim();
    
    console.log('✅ Test code generated successfully');
    
    // Cleanup: disconnect MCP
    await playwrightMCP.disconnect();
    console.log('🔒 MCP disconnected');
    
    return { 
      code: finalCode, 
      model: 'openai/gpt-5.2',
      recordedActions: recordedActions.length 
    };
    
  } catch (error) {
    console.error('❌ Test generation failed:', error.message);
    await playwrightMCP.disconnect();
    console.log('🔒 MCP disconnected due to error');
    throw new Error(`Test generation failed: ${error.message}`);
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
