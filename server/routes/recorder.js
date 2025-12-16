const express = require('express');
const router = express.Router();
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs-extra');
const { v4: uuidv4 } = require('uuid');
const { generateTestWithAI, fixTestCode } = require('../config/openrouter');
const playwrightMCP = require('../config/playwright-mcp');

// Launch Playwright Codegen
router.post('/launch-codegen', (req, res) => {
  const { url } = req.body;
  
  try {
    const codegen = spawn('npx', ['playwright', 'codegen', url || 'https://example.com'], {
      shell: true,
      detached: false
    });

    let output = '';
    
    codegen.stdout.on('data', (data) => {
      output += data.toString();
    });

    codegen.stderr.on('data', (data) => {
      output += data.toString();
    });

    res.json({ 
      success: true, 
      message: 'Playwright Codegen launched. The recorded code will appear in the Codegen window.',
      pid: codegen.pid
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// Save recorded test
router.post('/save-test', async (req, res) => {
  const { testName, testCode } = req.body;
  
  if (!testName || !testCode) {
    return res.status(400).json({ 
      success: false, 
      error: 'Test name and code are required' 
    });
  }

  try {
    const testId = uuidv4();
    const fileName = `${testName.replace(/\s+/g, '-').toLowerCase()}-${testId.slice(0, 8)}.spec.js`;
    const filePath = path.join(__dirname, '../../tests', fileName);
    
    // Transform test code: replace goto with waitForURL after first navigation
    const transformedCode = transformGotoToWaitForURL(testCode);
    
    await fs.writeFile(filePath, transformedCode);
    
    res.json({ 
      success: true, 
      message: 'Test saved successfully (navigations optimized)',
      fileName,
      filePath
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// Helper function to transform goto calls to waitForURL after first navigation
function transformGotoToWaitForURL(testCode) {
  const gotoPattern = /await\s+page\.goto\s*\(\s*['"`]([^'"`]+)['"`](?:\s*,\s*\{[^}]*\})?\s*\)/g;
  
  let matches = [];
  let match;
  
  // Find all goto calls
  while ((match = gotoPattern.exec(testCode)) !== null) {
    matches.push({
      fullMatch: match[0],
      url: match[1],
      index: match.index
    });
  }
  
  // Keep first goto, replace rest with waitForURL
  if (matches.length <= 1) {
    return testCode; // No transformation needed
  }
  
  let transformedCode = testCode;
  
  // Process in reverse order to maintain correct indices
  for (let i = matches.length - 1; i >= 1; i--) {
    const gotoCall = matches[i];
    const urlPattern = extractUrlPattern(gotoCall.url);
    const waitForURLCall = `await page.waitForURL(${urlPattern})`;
    
    transformedCode = 
      transformedCode.slice(0, gotoCall.index) +
      waitForURLCall +
      transformedCode.slice(gotoCall.index + gotoCall.fullMatch.length);
  }
  
  return transformedCode;
}

// Extract relevant URL pattern as regex
function extractUrlPattern(url) {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;
    const search = urlObj.search;
    
    // Get the most relevant part (path + search params if any)
    let pattern = pathname;
    
    // If there are search params, include them
    if (search) {
      pattern += search;
    }
    
    // Use Playwright's glob pattern instead of regex (more reliable and readable)
    // Replace numeric IDs with wildcards
    pattern = pattern.replace(/\/\d+/g, '/*');
    pattern = pattern.replace(/\/[a-f0-9]{8,}/g, '/*');
    
    // Return as glob pattern string
    return `'**${pattern}'`;
  } catch (e) {
    // If URL parsing fails, try to extract path from relative URL
    const pathMatch = url.match(/^([^?#]+)/);
    if (pathMatch) {
      let pattern = pathMatch[1];
      pattern = pattern.replace(/\/\d+/g, '/*');
      pattern = pattern.replace(/\/[a-f0-9]{8,}/g, '/*');
      return `'**${pattern}'`;
    }
    
    // Fallback: use exact string match with glob
    return `'**/${url.replace(/^https?:\/\/[^\/]+/, '')}'`;
  }
}

// Create test using AI (OpenRouter - DeepSeek V3.1) with Playwright MCP
router.post('/create-with-ai', async (req, res) => {
  const { description, url, context } = req.body;
  
  if (!description) {
    return res.status(400).json({ 
      success: false, 
      error: 'Test description is required' 
    });
  }

  try {
    // Generate test using OpenRouter AI with Playwright MCP page analysis
    const result = await generateTestWithAI(description, url, context);

    res.json({ 
      success: true, 
      testCode: result.code,
      message: `AI test generated successfully! Executed ${result.recordedActions} steps on live page.`,
      model: result.model,
      recordedActions: result.recordedActions
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// Test and fix code using AI with Playwright MCP
router.post('/test-and-fix', async (req, res) => {
  const { testCode, fileName } = req.body;
  
  if (!testCode) {
    return res.status(400).json({ 
      success: false, 
      error: 'Test code is required' 
    });
  }

  try {
    // Save test to file for MCP execution
    const tempFileName = fileName || `temp-test-${uuidv4().slice(0, 8)}.spec.js`;
    const tempPath = path.join(__dirname, '../../tests', tempFileName);
    await fs.writeFile(tempPath, testCode);

    console.log('🎭 Running test with Playwright MCP for live analysis...');
    
    // Use AI to fix the test with MCP execution
    const result = await fixTestCode(testCode, '', tempPath);
    
    if (result.executionResults && result.executionResults.success) {
      res.json({ 
        success: true, 
        message: 'Test passed successfully! ✅',
        fixedCode: result.code,
        executionResults: result.executionResults,
        model: result.model
      });
    } else {
      res.json({ 
        success: false, 
        message: 'Test failed. AI has generated a fixed version based on live execution.',
        errors: result.executionResults?.errors || [],
        executionLog: result.executionResults?.executionLog || [],
        originalCode: testCode,
        fixedCode: result.code,
        aiFixed: true,
        model: result.model,
        executionResults: result.executionResults
      });
    }
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

module.exports = router;
