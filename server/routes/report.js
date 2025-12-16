const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs-extra');
const axios = require('axios');
require('dotenv').config();

// Get all reports
router.get('/reports', async (req, res) => {
  try {
    const reportsDir = path.join(__dirname, '../../reports');
    const files = await fs.readdir(reportsDir);
    const reportFiles = files.filter(file => file.endsWith('.json'));
    
    const reports = await Promise.all(reportFiles.map(async (file) => {
      const filePath = path.join(reportsDir, file);
      const report = await fs.readJson(filePath);
      return report;
    }));
    
    // Sort by timestamp, newest first
    reports.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    
    res.json({ 
      success: true, 
      reports 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// Get specific report
router.get('/reports/:runId', async (req, res) => {
  const { runId } = req.params;
  
  try {
    const reportPath = path.join(__dirname, '../../reports', `${runId}.json`);
    const report = await fs.readJson(reportPath);
    
    res.json({ 
      success: true, 
      report 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// Get artifacts for a specific run
router.get('/artifacts/:runId', async (req, res) => {
  const { runId } = req.params;
  
  try {
    const artifactsDir = path.join(__dirname, '../../artifacts', runId);
    const exists = await fs.pathExists(artifactsDir);
    
    if (!exists) {
      return res.status(404).json({ 
        success: false, 
        error: 'Artifacts not found' 
      });
    }
    
    const files = await fs.readdir(artifactsDir);
    const artifacts = files.map(file => ({
      name: file,
      path: path.join(artifactsDir, file)
    }));
    
    res.json({ 
      success: true, 
      artifacts 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// Generate JIRA ticket markdown
router.post('/generate-jira-ticket', async (req, res) => {
  const { runId } = req.body;
  
  if (!runId) {
    return res.status(400).json({ 
      success: false, 
      error: 'Run ID is required' 
    });
  }

  try {
    const reportPath = path.join(__dirname, '../../reports', `${runId}.json`);
    const report = await fs.readJson(reportPath);
    
    // Get artifacts
    const artifactsDir = path.join(__dirname, '../../artifacts', runId);
    let artifacts = [];
    if (await fs.pathExists(artifactsDir)) {
      const files = await fs.readdir(artifactsDir);
      artifacts = files;
    }
    
    // Generate AI root cause analysis if test failed
    let rootCauseAnalysis = null;
    if (!report.passed) {
      console.log('🤖 Generating AI root cause analysis...');
      rootCauseAnalysis = await generateRootCauseAnalysis(report);
    }
    
    // Generate JIRA markdown
    const jiraMarkdown = generateJiraMarkdown(report, artifacts, rootCauseAnalysis);
    
    res.json({ 
      success: true, 
      markdown: jiraMarkdown,
      rootCauseAnalysis 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

function generateJiraMarkdown(report, artifacts, rootCauseAnalysis = null) {
  const status = report.passed ? '✅ PASSED' : '❌ FAILED';
  const date = new Date(report.timestamp).toLocaleString();
  
  let markdown = `# Test Run Report - ${status}\n\n`;
  
  // Test metadata table
  markdown += `| Field | Value |\n`;
  markdown += `|-------|-------|\n`;
  markdown += `| Test File | ${report.fileName} |\n`;
  markdown += `| Run ID | ${report.runId} |\n`;
  markdown += `| Date | ${date} |\n`;
  markdown += `| Status | ${status} |\n`;
  markdown += `| Exit Code | ${report.exitCode} |\n\n`;
  
  markdown += `## Summary\n\n`;
  if (report.passed) {
    markdown += `The test suite executed successfully with no failures.\n\n`;
  } else {
    markdown += `The test suite failed. Please review the error details below.\n\n`;
  }
  
  // Add AI Root Cause Analysis section for failed tests
  if (rootCauseAnalysis && !report.passed) {
    markdown += `## 🤖 AI Root Cause Analysis\n\n`;
    markdown += `**Issue Classification:** ${rootCauseAnalysis.classification}\n\n`;
    markdown += `**Severity:** ${rootCauseAnalysis.severity}\n\n`;
    
    markdown += `### Root Cause\n\n`;
    markdown += `> ${rootCauseAnalysis.rootCause}\n\n`;
    
    markdown += `### Detailed Analysis\n\n`;
    markdown += `${rootCauseAnalysis.detailedAnalysis}\n\n`;
    
    markdown += `### Suggested Fixes\n\n`;
    rootCauseAnalysis.suggestedFixes.forEach((fix, index) => {
      markdown += `${index + 1}. ${fix}\n`;
    });
    markdown += `\n`;
    
    if (rootCauseAnalysis.preventiveMeasures && rootCauseAnalysis.preventiveMeasures.length > 0) {
      markdown += `### Preventive Measures\n\n`;
      rootCauseAnalysis.preventiveMeasures.forEach((measure) => {
        markdown += `- ${measure}\n`;
      });
      markdown += `\n`;
    }
  }
  
  if (report.errorOutput && report.errorOutput.trim()) {
    markdown += `## Error Output\n\n`;
    markdown += `\`\`\`\n${report.errorOutput}\n\`\`\`\n\n`;
  }
  
  if (report.output && report.output.trim()) {
    markdown += `## Test Output\n\n`;
    markdown += `<details>\n<summary>Click to expand test execution log</summary>\n\n`;
    markdown += `\`\`\`json\n${report.output}\n\`\`\`\n\n`;
    markdown += `</details>\n\n`;
  }
  
  if (artifacts.length > 0) {
    markdown += `## Artifacts\n\n`;
    markdown += `The following artifacts were generated during this test run:\n\n`;
    artifacts.forEach(artifact => {
      markdown += `- \`${artifact}\`\n`;
    });
    markdown += `\n`;
  }
  
  markdown += `## Artifacts Location\n\n`;
  markdown += `\`\`\`\n${report.artifactsPath}\n\`\`\`\n\n`;
  
  markdown += `## Next Steps\n\n`;
  if (!report.passed) {
    markdown += `1. Review the error output above\n`;
    markdown += `2. Check the test file for incorrect selectors\n`;
    markdown += `3. Use the "Heal Test" feature to automatically fix selector issues\n`;
    markdown += `4. Rerun the test to verify fixes\n`;
  } else {
    markdown += `✅ Test passed successfully - no action required\n`;
  }
  
  return markdown;
}

// AI-powered root cause analysis
async function generateRootCauseAnalysis(report) {
  const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
  const FREE_MODELS = [
    'nex-agi/deepseek-v3.1-nex-n1:free',
    'meta-llama/llama-3.2-3b-instruct:free',
    'meta-llama/llama-3.1-8b-instruct:free',
    'qwen/qwen-2-7b-instruct:free',
    'google/gemma-2-9b-it:free'
  ];
  
  if (!OPENROUTER_API_KEY) {
    console.warn('⚠️ OPENROUTER_API_KEY not configured - skipping AI analysis');
    return null;
  }
  
  const prompt = `You are a senior QA engineer and test automation expert. Analyze this Playwright test failure and provide a comprehensive root cause analysis.

TEST FAILURE REPORT:
Test File: ${report.fileName}
Exit Code: ${report.exitCode}
Timestamp: ${report.timestamp}

ERROR OUTPUT:
${report.errorOutput || 'No error output'}

TEST OUTPUT:
${report.output || 'No test output'}

Provide a detailed root cause analysis in the following JSON format:
{
  "classification": "Frontend Issue" | "Backend Issue" | "Test Infrastructure Issue" | "Environment Issue" | "Data Issue" | "Network Issue",
  "severity": "Critical" | "High" | "Medium" | "Low",
  "rootCause": "One sentence summary of the root cause",
  "detailedAnalysis": "Detailed explanation of why this error occurred, what specifically failed, and the technical context",
  "suggestedFixes": [
    "Specific fix 1 with code examples if applicable",
    "Specific fix 2 with code examples if applicable",
    "Specific fix 3 with code examples if applicable"
  ],
  "preventiveMeasures": [
    "Prevention measure 1",
    "Prevention measure 2"
  ]
}

IMPORTANT:
- Be specific and technical in your analysis
- If it's a selector issue, classify as "Frontend Issue"
- If it's an API/timeout issue, classify as "Backend Issue"
- If it's a test code issue, classify as "Test Infrastructure Issue"
- Include actual code snippets in suggested fixes when possible
- Base severity on impact to functionality

Respond ONLY with valid JSON.`;

  for (let i = 0; i < FREE_MODELS.length; i++) {
    const model = FREE_MODELS[i];
    console.log(`Trying model ${i + 1}/${FREE_MODELS.length}: ${model}`);
    
    try {
      const response = await axios.post(
        'https://openrouter.ai/api/v1/chat/completions',
        {
          model: model,
          messages: [
            {
              role: 'system',
              content: 'You are a senior QA automation expert specializing in Playwright test debugging. Provide detailed, technical root cause analysis.'
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          temperature: 0.3,
          max_tokens: 1500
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

      console.log(`✅ Root cause analysis generated with model: ${model}`);
      const aiResponse = response.data.choices[0].message.content;
      
      // Extract JSON from response
      const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const analysis = JSON.parse(jsonMatch[0]);
        return analysis;
      }
      
      return null;
    } catch (error) {
      const is429 = error.response?.status === 429;
      const errorMsg = error.response?.data?.error?.message || error.message;
      
      console.log(`❌ Model ${model} failed: ${errorMsg}`);
      
      if (is429 && i < FREE_MODELS.length - 1) {
        console.log('⏭️ Trying next model...');
        await new Promise(resolve => setTimeout(resolve, 1000));
        continue;
      }
      
      if (i === FREE_MODELS.length - 1) {
        console.warn('⚠️ All models failed for root cause analysis');
        return null;
      }
    }
  }
  
  return null;
}

module.exports = router;
