# QA Test Manager

A comprehensive QA testing application with frontend and backend for managing Playwright tests with AI assistance.

## Features

### 1. Recorder
- **Playwright Codegen**: Launch Playwright's codegen tool to record tests interactively
- **AI Test Creation**: Generate tests using Playwright MCP AI assistance
- **Test & Fix**: Automatically test and fix incorrect selectors or test issues using AI

### 2. Runner
- **View All Tests**: Browse all available test files
- **Run Tests**: Execute individual tests or the entire test suite
- **Heal Tests**: Use AI to automatically fix broken tests

### 3. Reports
- **Test Results**: View detailed test run results with timestamps
- **Artifacts**: All test runs save artifacts (screenshots, videos, traces)
- **JIRA Integration**: Generate JIRA ticket markdown from test run artifacts

## Installation

1. Install dependencies:
```bash
npm install
```

2. Install Playwright browsers:
```bash
npm run install-playwright
```

3. Set up environment variables:
```bash
cp .env.example .env
```

Then edit `.env` and add your OpenRouter API key:
```
OPENROUTER_API_KEY=your_api_key_here
```

Get your free API key from: https://openrouter.ai/

## Usage

1. Start the server:
```bash
npm start
```

Or for development with auto-reload:
```bash
npm run dev
```

2. Open your browser and navigate to:
```
http://localhost:3000
```

## Project Structure

```
play-wright/
├── server/
│   ├── index.js              # Main server file
│   └── routes/
│       ├── recorder.js        # Recorder endpoints
│       ├── runner.js          # Runner endpoints
│       └── report.js          # Report endpoints
├── public/
│   ├── index.html            # Frontend HTML
│   ├── styles.css            # Styles
│   └── app.js                # Frontend JavaScript
├── tests/                    # Saved test files
├── artifacts/                # Test run artifacts
├── reports/                  # Test run reports (JSON)
└── package.json
```

## API Endpoints

### Recorder
- `POST /api/recorder/launch-codegen` - Launch Playwright Codegen
- `POST /api/recorder/save-test` - Save a recorded test
- `POST /api/recorder/create-with-ai` - Generate test using AI
- `POST /api/recorder/test-and-fix` - Test and fix code issues

### Runner
- `GET /api/runner/tests` - Get all test files
- `POST /api/runner/run-test` - Run a specific test
- `POST /api/runner/run-all` - Run all tests
- `POST /api/runner/heal-test` - Heal a broken test with AI

### Reports
- `GET /api/report/reports` - Get all reports
- `GET /api/report/reports/:runId` - Get specific report
- `GET /api/report/artifacts/:runId` - Get artifacts for a run
- `POST /api/report/generate-jira-ticket` - Generate JIRA ticket markdown

## AI Integration

This application integrates with:

### OpenRouter (DeepSeek V3.1 Nex N1)
- **AI Test Generation**: Automatically creates Playwright tests from natural language descriptions
- **Test Fixing**: AI-powered automatic fixing of failed tests
- **Test Healing**: Improves test robustness and maintainability
- **Model**: DeepSeek V3.1 Nex N1 (free tier available)

### Playwright MCP (Model Context Protocol)
- Browser automation capabilities
- Interactive element selection
- Snapshot capture
- Direct browser control via MCP commands

The AI features are powered by OpenRouter's API using the DeepSeek V3.1 Nex N1 model, which provides:
- High-quality code generation
- Context-aware test creation
- Intelligent error fixing
- Free tier available for testing

## Technologies Used

- **Backend**: Node.js, Express
- **Frontend**: Vanilla JavaScript, HTML5, CSS3
- **Testing**: Playwright
- **Storage**: File system (JSON)

## Notes

- All test runs automatically save artifacts (screenshots, videos, traces)
- Reports are stored as JSON files for easy parsing
- JIRA ticket markdown follows JIRA's text formatting syntax
- The application uses a clean, modern UI with gradient themes

## Future Enhancements

- Real-time test execution updates via WebSockets
- Database integration for better report management
- User authentication and team collaboration features
- Advanced test scheduling
- Email notifications for test failures
- Integration with CI/CD pipelines
