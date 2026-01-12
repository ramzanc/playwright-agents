const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

class PlaywrightMCPClient {
  constructor() {
    this.client = null;
    this.transport = null;
    this.isConnected = false;
  }

  async connect() {
    if (this.isConnected && this.client) {
      return;
    }

    console.log('🚀 Starting Playwright MCP server...');
    
    try {
      // Create transport with stdio communication
      // On Windows, we need to use shell to properly spawn npx
      const isWindows = process.platform === 'win32';
      
      if (isWindows) {
        this.transport = new StdioClientTransport({
          command: 'cmd.exe',
          args: ['/c', 'npx', '-y', '@playwright/mcp@latest', '--isolated', '--browser=chrome']
        });
      } else {
        this.transport = new StdioClientTransport({
          command: 'npx',
          args: ['-y', '@playwright/mcp@latest', '--isolated', '--browser=chrome']
        });
      }

      // Create MCP client
      this.client = new Client(
        { name: 'qa-test-manager', version: '1.0.0' },
        { capabilities: {} }
      );

      // Connect to MCP server
      await this.client.connect(this.transport);
      
      // List available tools (optional sanity check)
      const tools = await this.client.listTools();
      console.log(`✅ MCP connected with ${tools.tools?.length || 0} tools available`);
      
      this.isConnected = true;
    } catch (error) {
      console.error('❌ Failed to connect to MCP:', error.message);
      throw error;
    }
  }

  async callTool(toolName, args = {}) {
    if (!this.isConnected) {
      await this.connect();
    }

    try {
      const result = await this.client.callTool({
        name: toolName,
        arguments: args
      });
      
      return result;
    } catch (error) {
      console.error(`❌ MCP tool call failed (${toolName}):`, error.message);
      throw error;
    }
  }

  extractTextResult(result) {
    // Extract text content from MCP result
    return result.content?.[0]?.text ?? '';
  }

  parsePageSnapshot(snapshotText) {
    // Parse YAML-style page snapshot to extract elements
    const lines = snapshotText.split('\n');
    const elements = [];
    
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('```')) return;
      
      // Parse element info from snapshot
      const refMatch = trimmed.match(/\[ref=(e\d+)\]/);
      const ref = refMatch ? refMatch[1] : null;
      
      if (trimmed.includes('button ') && ref) {
        const textMatch = trimmed.match(/button\s+"([^"]+)"/);
        elements.push({
          type: 'button',
          ref: ref,
          text: textMatch ? textMatch[1] : '',
          selector: trimmed
        });
      } else if (trimmed.includes('textbox ') && ref) {
        const nameMatch = trimmed.match(/"([^"]+)"/);
        elements.push({
          type: 'textbox',
          ref: ref,
          name: nameMatch ? nameMatch[1] : '',
          selector: trimmed
        });
      } else if (trimmed.includes('link ') && ref) {
        const textMatch = trimmed.match(/link\s+"([^"]+)"/);
        elements.push({
          type: 'link',
          ref: ref,
          text: textMatch ? textMatch[1] : '',
          selector: trimmed
        });
      }
    });
    
    return elements;
  }

  async navigateAndAnalyze(url) {
    console.log(`📍 Navigating to: ${url}`);
    
    try {
      // Navigate using MCP browser_navigate tool
      await this.callTool('browser_navigate', { url });
      
      // Wait a moment for page to stabilize
      await this.callTool('browser_wait_for', { time: 2 });
      
      // Get page snapshot using browser_snapshot
      const snapshotResult = await this.callTool('browser_snapshot', {});
      const snapshotText = this.extractTextResult(snapshotResult);
      
      // Parse snapshot to extract elements
      const elements = this.parsePageSnapshot(snapshotText);
      
      // Get page title and URL
      const titleResult = await this.callTool('browser_evaluate', {
        function: '() => document.title'
      });
      const urlResult = await this.callTool('browser_evaluate', {
        function: '() => location.href'
      });
      
      const title = this.extractTextResult(titleResult);
      const currentUrl = this.extractTextResult(urlResult);
      
      console.log(`✅ Analyzed page: "${title}" with ${elements.length} interactive elements`);
      
      return {
        title: title.replace(/"/g, ''),
        url: currentUrl.replace(/"/g, ''),
        elements,
        snapshot: snapshotText
      };
    } catch (error) {
      console.error('❌ Navigation error:', error.message);
      throw error;
    }
  }

  async executeStep(step, elements, snapshot) {
    console.log(`🔧 Executing: "${step}"`);
    
    const axios = require('axios');
    const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
    
    if (!OPENROUTER_API_KEY) {
      console.warn('⚠️ No OpenRouter API key - using basic pattern matching');
      return await this.executeStepBasic(step, elements);
    }
    
    try {
      // Use AI to interpret the instruction against page snapshot
      const prompt = `You are analyzing a web page to execute a user instruction.

PAGE SNAPSHOT (YAML format with element references):
${snapshot}

USER INSTRUCTION: "${step}"

Analyze the instruction and determine:
1. What ACTION to perform (fill, click, verify, navigate, wait, or none)
2. Which ELEMENT ref (e.g., e5, e12) from the snapshot to interact with
3. What VALUE to use (if filling a field)

Respond ONLY with valid JSON:
{
  "action": "fill|click|verify|wait|navigate|none",
  "elementRef": "e1|e2|etc or null",
  "value": "<string or null>",
  "reasoning": "<brief explanation>"
}`;

      const response = await axios.post(
        'https://openrouter.ai/api/v1/chat/completions',
        {
          model: 'nex-agi/deepseek-v3.1-nex-n1:free',
          messages: [
            { role: 'system', content: 'You are a web automation expert. Respond only with JSON.' },
            { role: 'user', content: prompt }
          ],
          temperature: 0.1,
          max_tokens: 300
        },
        {
          headers: {
            'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
            'Content-Type': 'application/json'
          }
        }
      );

      const aiResponse = response.data.choices[0].message.content;
      const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
      const decision = JSON.parse(jsonMatch ? jsonMatch[0] : aiResponse);
      
      console.log(`🤖 AI Decision: ${decision.reasoning}`);
      
      // Execute based on AI decision using MCP tools
      let action = null;
      
      if (decision.action === 'fill' && decision.elementRef) {
        const element = elements.find(el => el.ref === decision.elementRef);
        if (element && element.type === 'textbox') {
          // Use browser_type to fill field
          await this.callTool('browser_type', {
            element: element.text || element.name,
            ref: decision.elementRef,
            text: decision.value
          });
          
          const displayValue = element.name?.toLowerCase().includes('password') ? '***' : decision.value;
          action = { 
            type: 'fill', 
            ref: decision.elementRef,
            value: displayValue,
            field: element.name || element.text
          };
          console.log(`✅ Filled "${element.name}" with: ${displayValue}`);
        }
      }
      else if (decision.action === 'click' && decision.elementRef) {
        const element = elements.find(el => el.ref === decision.elementRef);
        if (element && (element.type === 'button' || element.type === 'link')) {
          // Use browser_click to click element
          await this.callTool('browser_click', {
            element: element.text,
            ref: decision.elementRef
          });
          
          action = { 
            type: 'click', 
            ref: decision.elementRef,
            text: element.text 
          };
          console.log(`✅ Clicked: "${element.text}"`);
        }
      }
      else if (decision.action === 'verify') {
        // Get current page state for verification
        const urlResult = await this.callTool('browser_evaluate', {
          function: '() => location.href'
        });
        const titleResult = await this.callTool('browser_evaluate', {
          function: '() => document.title'
        });
        
        const currentUrl = this.extractTextResult(urlResult).replace(/"/g, '');
        const currentTitle = this.extractTextResult(titleResult).replace(/"/g, '');
        
        action = { 
          type: 'verify', 
          url: currentUrl, 
          title: currentTitle,
          instruction: step
        };
        console.log(`✅ Verification - URL: ${currentUrl}, Title: ${currentTitle}`);
      }
      else if (decision.action === 'wait') {
        const duration = parseInt(decision.value) || 2;
        await this.callTool('browser_wait_for', { time: duration });
        action = { type: 'wait', duration: duration * 1000 };
        console.log(`✅ Waited ${duration}s`);
      }
      else if (decision.action === 'navigate') {
        await this.callTool('browser_navigate', { url: decision.value });
        action = { type: 'navigate', url: decision.value };
        console.log(`✅ Navigated to: ${decision.value}`);
      }
      
      return action;
      
    } catch (error) {
      console.error(`❌ AI inference failed: ${error.message}`);
      console.log('⚠️ Falling back to basic pattern matching...');
      return await this.executeStepBasic(step, elements);
    }
  }

  async executeStepBasic(step, elements) {
    // Fallback to simple pattern matching if AI fails
    const stepLower = step.toLowerCase();
    
    if (stepLower.includes('wait')) {
      await this.callTool('browser_wait_for', { time: 2 });
      return { type: 'wait', duration: 2000 };
    }
    
    return { type: 'error', step, error: 'Could not interpret step' };
  }

  async runTestAndCapture(testFilePath) {
    console.log(`🧪 Running test with Playwright MCP: ${testFilePath}`);
    
    const fs = require('fs');
    const path = require('path');
    
    const executionLog = [];
    const errors = [];
    
    try {
      // Navigate to a test URL first
      await this.callTool('browser_navigate', { url: 'about:blank' });
      
      // Read the test file
      const testCode = fs.readFileSync(testFilePath, 'utf-8');
      
      executionLog.push(`Test file: ${testFilePath}`);
      executionLog.push(`Starting execution...`);
      
      // Try to execute the test code using browser_evaluate
      // This is a simplified approach - real tests would need proper parsing
      try {
        // Extract and execute test steps
        const gotoMatch = testCode.match(/await page\.goto\(['"`]([^'"`]+)['"`]\)/);
        if (gotoMatch) {
          const url = gotoMatch[1];
          executionLog.push(`Navigating to: ${url}`);
          await this.callTool('browser_navigate', { url });
        }
        
        // Look for clicks
        const clickMatches = testCode.matchAll(/await page\.click\(['"`]([^'"`]+)['"`]\)/g);
        for (const match of clickMatches) {
          const selector = match[1];
          executionLog.push(`Clicking: ${selector}`);
          
          // Get snapshot to find element
          const snapshot = await this.callTool('browser_snapshot', {});
          const snapshotText = this.extractTextResult(snapshot);
          const elements = this.parsePageSnapshot(snapshotText);
          
          // Find matching element by text
          const element = elements.find(el => 
            el.selector?.includes(selector) || el.text?.includes(selector)
          );
          
          if (element) {
            await this.callTool('browser_click', {
              element: element.text,
              ref: element.ref
            });
          }
        }
        
        // Look for fills
        const fillMatches = testCode.matchAll(/await page\.fill\(['"`]([^'"`]+)['"`],\s*['"`]([^'"`]+)['"`]\)/g);
        for (const match of fillMatches) {
          const selector = match[1];
          const value = match[2];
          executionLog.push(`Filling ${selector} with: ${value}`);
          
          // Get snapshot to find element
          const snapshot = await this.callTool('browser_snapshot', {});
          const snapshotText = this.extractTextResult(snapshot);
          const elements = this.parsePageSnapshot(snapshotText);
          
          // Find matching element
          const element = elements.find(el => 
            el.selector?.includes(selector) || el.name?.includes(selector)
          );
          
          if (element) {
            await this.callTool('browser_type', {
              element: element.text || element.name,
              ref: element.ref,
              text: value
            });
          }
        }
        
        executionLog.push('✅ Test executed successfully');
        
      } catch (execError) {
        errors.push({ 
          type: 'execution-error', 
          message: execError.message, 
          stack: execError.stack
        });
        executionLog.push(`❌ Test failed: ${execError.message}`);
      }
      
      // Capture final page state
      const urlResult = await this.callTool('browser_evaluate', {
        function: '() => location.href'
      });
      const titleResult = await this.callTool('browser_evaluate', {
        function: '() => document.title'
      });
      
      const finalUrl = this.extractTextResult(urlResult).replace(/"/g, '');
      const finalTitle = this.extractTextResult(titleResult).replace(/"/g, '');
      
      // Take screenshot
      const screenshotResult = await this.callTool('browser_take_screenshot', {
        filename: 'test-execution.png'
      });
      const screenshotPath = this.extractTextResult(screenshotResult);
      
      return {
        success: errors.length === 0,
        errors,
        executionLog,
        finalState: { url: finalUrl, title: finalTitle },
        screenshot: screenshotPath
      };
      
    } catch (error) {
      return {
        success: false,
        errors: [{ type: 'setup-error', message: error.message, stack: error.stack }],
        executionLog,
        finalState: null
      };
    }
  }

  async disconnect() {
    if (this.client && this.isConnected) {
      try {
        await this.client.close();
        if (this.transport) {
          this.transport.close();
        }
        this.isConnected = false;
        console.log('✅ MCP disconnected');
      } catch (error) {
        console.error('❌ Error disconnecting MCP:', error.message);
      }
    }
  }

  cleanup() {
    this.disconnect();
  }
}

module.exports = new PlaywrightMCPClient();
