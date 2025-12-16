# Playwright MCP Integration

## Overview

This project now uses the **official Playwright MCP (Model Context Protocol)** integration for test generation, execution, healing, and validation. Based on [Autify's implementation](https://autify.com/blog/playwright-mcp), we've integrated the MCP SDK to communicate with Playwright using structured tools instead of direct browser automation.

## What is MCP?

**MCP (Model Context Protocol)** is a standardized protocol that allows a "client" to talk to a "tool server":

- **Client**: Your Node.js application (the QA Test Manager)
- **Tool Server**: Playwright MCP server (`@playwright/mcp@latest`)
- **Communication**: JSON-RPC over stdio (standard input/output)

Instead of managing browser instances directly, the client sends structured requests to the MCP server, which drives a real browser using Playwright and returns structured results.

## Architecture Flow

```
┌─────────────────┐
│  QA Test App    │
│  (Client)       │
└────────┬────────┘
         │
         │ MCP Request (JSON-RPC)
         │ e.g., browser_navigate, browser_click
         ▼
┌─────────────────┐
│ Playwright MCP  │
│ Server          │
└────────┬────────┘
         │
         │ Playwright Commands
         ▼
┌─────────────────┐
│ Real Browser    │
│ (Chromium)      │
└─────────────────┘
         │
         │ Structured Response
         │ (page snapshot, title, URL, etc.)
         ▼
┌─────────────────┐
│  QA Test App    │
└─────────────────┘
```

## MCP Tools Used

### Navigation & Page State

- **`browser_navigate`** - Navigate to a URL
  ```javascript
  await client.callTool('browser_navigate', { url: 'https://example.com' });
  ```

- **`browser_snapshot`** - Get accessibility snapshot of page (YAML format with element refs)
  ```javascript
  const snapshot = await client.callTool('browser_snapshot', {});
  // Returns: "- button 'Login' [ref=e5]"
  ```

- **`browser_evaluate`** - Execute JavaScript in page context
  ```javascript
  const title = await client.callTool('browser_evaluate', { 
    function: '() => document.title' 
  });
  ```

### Interactions

- **`browser_click`** - Click an element by reference
  ```javascript
  await client.callTool('browser_click', { 
    element: 'Login button',
    ref: 'e5' 
  });
  ```

- **`browser_type`** - Type text into an input field
  ```javascript
  await client.callTool('browser_type', { 
    element: 'Email field',
    ref: 'e3',
    text: 'user@example.com'
  });
  ```

- **`browser_wait_for`** - Wait for text to appear or time to pass
  ```javascript
  await client.callTool('browser_wait_for', { time: 2 }); // Wait 2 seconds
  await client.callTool('browser_wait_for', { text: 'Welcome' }); // Wait for text
  ```

### Evidence Collection

- **`browser_take_screenshot`** - Capture screenshot
  ```javascript
  await client.callTool('browser_take_screenshot', { 
    filename: 'test-result.png' 
  });
  ```

## Implementation Details

### PlaywrightMCPClient (`server/config/playwright-mcp.js`)

The MCP client handles all communication with the Playwright MCP server:

#### Key Methods

1. **`connect()`** - Start MCP server and establish connection
   ```javascript
   const transport = new StdioClientTransport({
     command: 'npx',
     args: ['-y', '@playwright/mcp@latest', '--isolated', '--browser=chrome']
   });
   
   const client = new Client(
     { name: 'qa-test-manager', version: '1.0.0' },
     { capabilities: {} }
   );
   
   await client.connect(transport);
   ```

2. **`navigateAndAnalyze(url)`** - Navigate to page and extract elements
   - Navigates using `browser_navigate`
   - Gets page snapshot with `browser_snapshot`
   - Parses YAML snapshot to extract interactive elements (buttons, inputs, links)
   - Returns: `{ title, url, elements, snapshot }`

3. **`executeStep(step, elements, snapshot)`** - AI-powered step execution
   - Sends page snapshot + user instruction to OpenRouter AI
   - AI analyzes and returns: `{ action, elementRef, value, reasoning }`
   - Executes action using appropriate MCP tool:
     - Fill → `browser_type`
     - Click → `browser_click`
     - Verify → `browser_evaluate`
     - Navigate → `browser_navigate`
     - Wait → `browser_wait_for`

4. **`runTestAndCapture(testFilePath)`** - Execute test file with MCP
   - Reads test file
   - Parses and executes test steps using MCP tools
   - Captures execution log and errors
   - Returns: `{ success, errors, executionLog, finalState, screenshot }`

5. **`disconnect()`** - Clean shutdown of MCP connection
   ```javascript
   await client.close();
   transport.close();
   ```

### Element Reference System

Playwright MCP uses **element references** (e.g., `e1`, `e5`, `e12`) instead of CSS selectors:

```yaml
Page Snapshot:
- textbox "Email" [ref=e3]
- textbox "Password" [ref=e4] 
- button "Login" [ref=e5]
```

**Benefits:**
- More stable than CSS selectors
- Based on accessibility tree
- Changes with page, not arbitrary class names
- AI can reason about elements using their semantic roles

### AI Integration Flow

1. **Navigate** to page → Get snapshot
2. **Parse** user description into steps
3. For each step:
   - Send snapshot + step to AI
   - AI returns which element (ref) and what action
   - Execute using MCP tool
   - Refresh snapshot
4. **Record** all successful actions
5. **Generate** test code from recorded actions

## Advantages Over Direct Playwright

### Before (Direct Playwright)
```javascript
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('https://example.com');
await page.fill('#email', 'user@example.com');
await page.click('button:has-text("Login")');
await browser.close();
```

**Issues:**
- Manual browser lifecycle management
- Hardcoded selectors (`#email`, `button:has-text()`)
- No structured element information
- Must handle browser state ourselves

### After (Playwright MCP)
```javascript
await mcp.callTool('browser_navigate', { url: 'https://example.com' });
const snapshot = await mcp.callTool('browser_snapshot', {});
// Get structured element list with refs
await mcp.callTool('browser_type', { 
  element: 'Email', 
  ref: 'e3', 
  text: 'user@example.com' 
});
await mcp.callTool('browser_click', { element: 'Login', ref: 'e5' });
```

**Benefits:**
- ✅ No browser lifecycle management
- ✅ Structured element references (accessibility-based)
- ✅ Cleaner API surface
- ✅ AI can reason about page structure
- ✅ Standardized protocol (works with any MCP client)
- ✅ Better for healing (get fresh snapshot → find new refs)

## Test Generation Workflow

### 1. User Input
```
Description: "Login with email 'user@example.com' and password 'pass123'. Click login button."
URL: https://example.com/login
```

### 2. MCP Execution
```javascript
// Navigate
await mcp.callTool('browser_navigate', { url: 'https://example.com/login' });

// Get snapshot
const snapshot = await mcp.callTool('browser_snapshot', {});
// Snapshot: "- textbox 'Email' [ref=e3]\n- textbox 'Password' [ref=e4]\n- button 'Login' [ref=e5]"

// AI interprets "Login with email..." against snapshot
// AI Response: { action: 'fill', elementRef: 'e3', value: 'user@example.com' }
await mcp.callTool('browser_type', { element: 'Email', ref: 'e3', text: 'user@example.com' });

// Next step...
await mcp.callTool('browser_type', { element: 'Password', ref: 'e4', text: 'pass123' });
await mcp.callTool('browser_click', { element: 'Login', ref: 'e5' });
```

### 3. Record Actions
```javascript
recordedActions = [
  { type: 'fill', ref: 'e3', value: 'user@example.com', field: 'Email' },
  { type: 'fill', ref: 'e4', value: '***', field: 'Password' },
  { type: 'click', ref: 'e5', text: 'Login' }
];
```

### 4. Generate Test Code
AI converts recorded actions to proper Playwright test:
```javascript
const { test, expect } = require('@playwright/test');

test('Login test', async ({ page }) => {
  await page.goto('https://example.com/login');
  await page.getByLabel('Email').fill('user@example.com');
  await page.getByLabel('Password').fill('pass123');
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page).toHaveURL(/dashboard/);
});
```

## Healing & Fix Workflow

When a test fails, we use MCP to:

1. **Re-run test** with live browser via MCP
2. **Capture** real execution log, errors, screenshots
3. **Get fresh snapshot** at failure point
4. **AI analyzes**:
   - Old recorded actions (what worked before)
   - New page snapshot (current state)
   - Error output
5. **Generate fix** with updated selectors/logic

This is more accurate than fixing from error logs alone because we have:
- Live page state
- Current element refs
- Visual evidence (screenshots)

## Configuration

### MCP Server Flags

In `playwright-mcp.js`, we start the server with:
```javascript
args: ['-y', '@playwright/mcp@latest', '--isolated', '--browser=chrome']
```

**Flags:**
- `--isolated` - Clean browser context per run (no shared state)
- `--browser=chrome` - Use Chrome (alternatives: `chromium`, `firefox`, `webkit`)
- `--headless` - Run headless (remove to see browser during dev)

### Dependencies

Required packages in `package.json`:
```json
{
  "@modelcontextprotocol/sdk": "^0.5.0",
  "@playwright/test": "^1.40.0"
}
```

The MCP server itself (`@playwright/mcp@latest`) is run via `npx`, so it's always latest.

## Comparison: Before vs After

| Feature | Before (Direct Playwright) | After (Playwright MCP) |
|---------|---------------------------|------------------------|
| Browser Control | Manual launch/close | Managed by MCP server |
| Element Selection | CSS selectors | Element refs (e1, e5) |
| Page Analysis | Manual DOM queries | Structured snapshot (YAML) |
| AI Integration | Text-based prompts | Structured page state |
| Healing | Regenerate from scratch | Use live snapshot + refs |
| Test Execution | Run Playwright CLI | Execute via MCP tools |
| Evidence | Manual screenshots | Built-in `browser_take_screenshot` |

## Next Steps

1. **Test the Integration**: Run test generation in the app to verify MCP execution
2. **Verify Healing**: Try "Heal Test" feature with a failing test
3. **Monitor MCP Output**: Check console logs for MCP tool calls
4. **Optimize AI Prompts**: Refine how we describe page snapshots to AI
5. **Error Handling**: Add retry logic for MCP connection failures

## Resources

- [Playwright MCP Documentation](https://autify.com/blog/playwright-mcp)
- [Model Context Protocol Spec](https://modelcontextprotocol.io/)
- [OpenRouter API](https://openrouter.ai/)
- [Playwright Documentation](https://playwright.dev/)
