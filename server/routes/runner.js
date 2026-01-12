const express = require('express');
const router = express.Router();
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs-extra');
const { v4: uuidv4 } = require('uuid');
const { healTest } = require('../config/openrouter');
const playwrightMCP = require('../config/playwright-mcp');

// Get all tests
router.get('/tests', async (req, res) => {
  try {
    const testsDir = path.join(__dirname, '../../tests');
    const files = await fs.readdir(testsDir);
    const testFiles = files.filter(file => file.endsWith('.spec.js'));
    
    const tests = await Promise.all(testFiles.map(async (file) => {
      const filePath = path.join(testsDir, file);
      const stats = await fs.stat(filePath);
      const content = await fs.readFile(filePath, 'utf8');
      
      // Extract test name from content
      const testNameMatch = content.match(/test\(['"](.+?)['"]/);
      const testName = testNameMatch ? testNameMatch[1] : file;
      
      return {
        id: file,
        name: testName,
        fileName: file,
        filePath,
        created: stats.birthtime,
        modified: stats.mtime,
        size: stats.size
      };
    }));
    
    res.json({ 
      success: true, 
      tests 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// Run a specific test
router.post('/run-test', async (req, res) => {
  const { fileName } = req.body;
  
  if (!fileName) {
    return res.status(400).json({ 
      success: false, 
      error: 'File name is required' 
    });
  }

  try {
    const runId = uuidv4();
    const artifactsDir = path.join(__dirname, '../../artifacts', runId);
    await fs.ensureDir(artifactsDir);

    const testProcess = spawn('npx', [
      'playwright', 
      'test', 
      fileName,
      '--headed',
      '--reporter=json',
      '--timeout=90000'
    ], {
      cwd: path.join(__dirname, '../../tests'),
      shell: true
    });

    let output = '';
    let errorOutput = '';

    testProcess.stdout.on('data', (data) => {
      output += data.toString();
    });

    testProcess.stderr.on('data', (data) => {
      errorOutput += data.toString();
    });

    testProcess.on('close', async (code) => {
      const result = {
        runId,
        fileName,
        timestamp: new Date().toISOString(),
        exitCode: code,
        passed: code === 0,
        output,
        errorOutput,
        artifactsPath: artifactsDir
      };

      // Save report
      const reportPath = path.join(__dirname, '../../reports', `${runId}.json`);
      await fs.writeJson(reportPath, result, { spaces: 2 });

      res.json({ 
        success: true, 
        result 
      });
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// Run all tests
router.post('/run-all', async (req, res) => {
  try {
    const runId = uuidv4();
    const artifactsDir = path.join(__dirname, '../../artifacts', runId);
    await fs.ensureDir(artifactsDir);

    const testProcess = spawn('npx', [
      'playwright', 
      'test',
      '--headed',
      '--reporter=json',
      '--timeout=90000'
    ], {
      cwd: path.join(__dirname, '../../tests'),
      shell: true
    });

    let output = '';
    let errorOutput = '';

    testProcess.stdout.on('data', (data) => {
      output += data.toString();
    });

    testProcess.stderr.on('data', (data) => {
      errorOutput += data.toString();
    });

    testProcess.on('close', async (code) => {
      const result = {
        runId,
        fileName: 'all-tests',
        timestamp: new Date().toISOString(),
        exitCode: code,
        passed: code === 0,
        output,
        errorOutput,
        artifactsPath: artifactsDir
      };

      // Save report
      const reportPath = path.join(__dirname, '../../reports', `${runId}.json`);
      await fs.writeJson(reportPath, result, { spaces: 2 });

      res.json({ 
        success: true, 
        result 
      });
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// Heal test using AI with Playwright MCP
router.post('/heal-test', async (req, res) => {
  const { fileName, context } = req.body;
  
  if (!fileName) {
    return res.status(400).json({ 
      success: false, 
      error: 'File name is required' 
    });
  }

  try {
    const filePath = path.join(__dirname, '../../tests', fileName);
    const testCode = await fs.readFile(filePath, 'utf8');

    console.log('🎭 Healing test with Playwright MCP live execution analysis...');
    
    // Use AI to heal the test with MCP execution
    const result = await healTest(testCode, context, filePath);
    
    // Save healed version
    const healedFileName = fileName.replace('.spec.js', '-healed.spec.js');
    const healedPath = path.join(__dirname, '../../tests', healedFileName);
    await fs.writeFile(healedPath, result.code);
    
    res.json({ 
      success: true, 
      message: 'Test healed successfully using AI with live execution analysis! 🎯',
      originalCode: testCode,
      healedCode: result.code,
      healedFileName: healedFileName,
      model: result.model,
      executionResults: result.executionResults
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

module.exports = router;
