# 🎭 QA Test Manager - Setup Instructions

## Quick Start

1. **Install dependencies**
```bash
npm install
```

2. **Install Playwright browsers**
```bash
npm run install-playwright
```

3. **Configure OpenRouter API**

Copy the example environment file:
```bash
copy .env.example .env
```

Edit `.env` and add your OpenRouter API key:
```
OPENROUTER_API_KEY=your_openrouter_api_key_here
```

**Get your FREE API key:**
- Visit: https://openrouter.ai/
- Sign up for a free account
- Get your API key from the dashboard
- The DeepSeek V3.1 Nex N1 model is available on the free tier!

4. **Start the server**
```bash
npm start
```

5. **Open the app**
Navigate to: http://localhost:3000

## Features Overview

### 🤖 AI-Powered Test Creation (DeepSeek V3.1)
- Generate Playwright tests from natural language descriptions
- Automatic test code generation based on requirements
- Context-aware test creation

### 🔧 AI-Powered Test Fixing
- Automatically detects and fixes failing tests
- Intelligent selector updates
- Error resolution with explanations

### 💊 AI-Powered Test Healing
- Improves test robustness
- Replaces brittle selectors with stable ones
- Adds proper wait conditions and error handling

### 🎬 Playwright MCP Integration
- Browser automation via MCP protocol
- Interactive element selection
- Direct browser control
- Snapshot capture capabilities

## Environment Variables

Create a `.env` file with:

```env
# Required: OpenRouter API Key for AI features
OPENROUTER_API_KEY=your_key_here

# Optional: Custom port (default: 3000)
PORT=3000

# Optional: Change AI model (default: DeepSeek V3.1)
OPENROUTER_MODEL=nousresearch/deepseek-v3-1-nex-n1:free
```

## Testing the Integration

1. Go to the **Recorder** tab
2. Click "Generate Test with AI"
3. Enter a description like: "Login to the application with username and password"
4. Enter the URL of your application
5. Click "Generate Test with AI"
6. The AI will create a complete Playwright test!

## Troubleshooting

**"API Key not configured" error:**
- Make sure you created the `.env` file
- Verify your OpenRouter API key is correct
- Restart the server after adding the API key

**"Model not available" error:**
- Check your OpenRouter account has access to DeepSeek V3.1
- Verify you're using the correct model name

**MCP features not working:**
- Ensure `@modelcontextprotocol/sdk` is installed
- Check that Playwright is properly installed

## Advanced Configuration

### Using Different AI Models

You can use any OpenRouter model by changing the `OPENROUTER_MODEL` in your `.env`:

```env
# Free models:
OPENROUTER_MODEL=nousresearch/deepseek-v3-1-nex-n1:free
OPENROUTER_MODEL=meta-llama/llama-3.1-8b-instruct:free

# Paid models (better quality):
OPENROUTER_MODEL=anthropic/claude-3.5-sonnet
OPENROUTER_MODEL=openai/gpt-4-turbo
```

Check available models at: https://openrouter.ai/models

Enjoy your AI-powered QA testing! 🚀
