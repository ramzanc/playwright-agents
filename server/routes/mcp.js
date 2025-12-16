const express = require('express');
const router = express.Router();
const playwrightMCP = require('../config/playwright-mcp');

// MCP Snapshot
router.post('/snapshot', async (req, res) => {
  try {
    const result = await playwrightMCP.executeSnapshot();
    res.json({ 
      success: true, 
      snapshot: result.snapshot 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// MCP Navigate
router.post('/navigate', async (req, res) => {
  const { url } = req.body;
  
  if (!url) {
    return res.status(400).json({ 
      success: false, 
      error: 'URL is required' 
    });
  }

  try {
    const result = await playwrightMCP.navigateToUrl(url);
    res.json({ 
      success: true, 
      output: result.output 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// MCP Click
router.post('/click', async (req, res) => {
  const { selector, description } = req.body;
  
  if (!selector || !description) {
    return res.status(400).json({ 
      success: false, 
      error: 'Selector and description are required' 
    });
  }

  try {
    const result = await playwrightMCP.clickElement(selector, description);
    res.json({ 
      success: true, 
      output: result.output 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// MCP Type
router.post('/type', async (req, res) => {
  const { selector, text, description } = req.body;
  
  if (!selector || !text || !description) {
    return res.status(400).json({ 
      success: false, 
      error: 'Selector, text, and description are required' 
    });
  }

  try {
    const result = await playwrightMCP.typeText(selector, text, description);
    res.json({ 
      success: true, 
      output: result.output 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// MCP Run Code
router.post('/run-code', async (req, res) => {
  const { code } = req.body;
  
  if (!code) {
    return res.status(400).json({ 
      success: false, 
      error: 'Code is required' 
    });
  }

  try {
    const result = await playwrightMCP.runCodeSnippet(code);
    res.json({ 
      success: true, 
      output: result.output 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

module.exports = router;
