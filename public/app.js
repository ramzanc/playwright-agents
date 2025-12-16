const API_BASE = 'http://localhost:3000/api';

// Tab switching
document.querySelectorAll('.tab-button').forEach(button => {
    button.addEventListener('click', () => {
        const tabName = button.dataset.tab;
        
        // Remove active class from all tabs and buttons
        document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
        
        // Add active class to clicked button and corresponding content
        button.classList.add('active');
        document.getElementById(tabName).classList.add('active');
        
        // Load data when switching to certain tabs
        if (tabName === 'runner') {
            loadTests();
        } else if (tabName === 'reports') {
            loadReports();
        }
    });
});

// RECORDER FUNCTIONS
async function launchCodegen() {
    const url = document.getElementById('codegenUrl').value;
    const output = document.getElementById('recorderOutput');
    
    output.innerHTML = '<div class="info-message">Launching Playwright Codegen...</div>';
    
    try {
        const response = await fetch(`${API_BASE}/recorder/launch-codegen`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url })
        });
        
        const data = await response.json();
        
        if (data.success) {
            output.innerHTML = `<div class="success-message">${data.message}</div>`;
        } else {
            output.innerHTML = `<div class="error-message">Error: ${data.error}</div>`;
        }
    } catch (error) {
        output.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
    }
}

async function createWithAI() {
    const url = document.getElementById('aiTestUrl').value;
    const description = document.getElementById('aiTestDescription').value;
    const output = document.getElementById('recorderOutput');
    
    if (!description.trim()) {
        output.innerHTML = '<div class="error-message">Please provide a test description</div>';
        return;
    }
    
    output.innerHTML = '<div class="info-message">🤖 Generating test with AI... Please wait, this may take 10-15 seconds...</div>';
    
    try {
        console.log('Sending request to AI...');
        const response = await fetch(`${API_BASE}/recorder/create-with-ai`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ description, url })
        });
        
        console.log('Response status:', response.status);
        const data = await response.json();
        console.log('Response data:', data);
        
        if (data.success) {
            document.getElementById('testCode').value = data.testCode;
            output.innerHTML = `<div class="success-message">✅ ${data.message}<br>Model: ${data.model || 'AI'}</div>`;
        } else {
            output.innerHTML = `<div class="error-message">❌ Error: ${data.error}</div>`;
        }
    } catch (error) {
        console.error('Frontend error:', error);
        output.innerHTML = `<div class="error-message">❌ Error: ${error.message}<br>Check browser console for details.</div>`;
    }
}

async function saveTest() {
    const testName = document.getElementById('testName').value;
    const testCode = document.getElementById('testCode').value;
    const output = document.getElementById('recorderOutput');
    
    if (!testName.trim() || !testCode.trim()) {
        output.innerHTML = '<div class="error-message">Please provide both test name and code</div>';
        return;
    }
    
    output.innerHTML = '<div class="info-message">Saving test...</div>';
    
    try {
        const response = await fetch(`${API_BASE}/recorder/save-test`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ testName, testCode })
        });
        
        const data = await response.json();
        
        if (data.success) {
            output.innerHTML = `<div class="success-message">Test saved successfully as ${data.fileName}</div>`;
            document.getElementById('testName').value = '';
            document.getElementById('testCode').value = '';
        } else {
            output.innerHTML = `<div class="error-message">Error: ${data.error}</div>`;
        }
    } catch (error) {
        output.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
    }
}

async function testAndFix() {
    const testCode = document.getElementById('testCode').value;
    const output = document.getElementById('recorderOutput');
    
    if (!testCode.trim()) {
        output.innerHTML = '<div class="error-message">Please provide test code to test</div>';
        return;
    }
    
    output.innerHTML = '<div class="info-message">Testing code and checking for issues...</div>';
    
    try {
        const response = await fetch(`${API_BASE}/recorder/test-and-fix`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ testCode })
        });
        
        const data = await response.json();
        
        if (data.success) {
            output.innerHTML = `<div class="success-message">${data.message}</div>`;
            if (data.fixedCode) {
                document.getElementById('testCode').value = data.fixedCode;
            }
        } else {
            let html = `<div class="error-message">${data.message}</div>`;
            if (data.errors) {
                html += `<pre>${escapeHtml(data.errors)}</pre>`;
            }
            if (data.aiFixed && data.fixedCode) {
                html += `<div class="success-message">AI has generated a fixed version! Model: ${data.model}</div>`;
                html += `<button onclick="applyFixedCode()" class="btn btn-success" style="margin-top:10px">Apply Fixed Code</button>`;
                window.fixedCodeBuffer = data.fixedCode;
            }
            if (data.suggestions) {
                html += `<div class="info-message">${data.suggestions}</div>`;
            }
            output.innerHTML = html;
        }
    } catch (error) {
        output.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
    }
}

// RUNNER FUNCTIONS
async function loadTests() {
    const testsList = document.getElementById('testsList');
    testsList.innerHTML = '<div class="info-message">Loading tests...</div>';
    
    try {
        const response = await fetch(`${API_BASE}/runner/tests`);
        const data = await response.json();
        
        if (data.success) {
            if (data.tests.length === 0) {
                testsList.innerHTML = '';
            } else {
                testsList.innerHTML = data.tests.map(test => `
                    <div class="test-card">
                        <h3>${escapeHtml(test.name)}</h3>
                        <p><strong>File:</strong> ${escapeHtml(test.fileName)}</p>
                        <p><strong>Created:</strong> ${new Date(test.created).toLocaleString()}</p>
                        <p><strong>Modified:</strong> ${new Date(test.modified).toLocaleString()}</p>
                        <div class="actions">
                            <button onclick="runTest('${escapeHtml(test.fileName)}')" class="btn btn-success">Run Test</button>
                            <button onclick="healTest('${escapeHtml(test.fileName)}')" class="btn btn-warning">Heal Test</button>
                        </div>
                    </div>
                `).join('');
            }
        } else {
            testsList.innerHTML = `<div class="error-message">Error: ${data.error}</div>`;
        }
    } catch (error) {
        testsList.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
    }
}

async function runTest(fileName) {
    const output = document.getElementById('runnerOutput');
    output.innerHTML = `<div class="info-message">Running test: ${fileName}...</div>`;
    
    try {
        const response = await fetch(`${API_BASE}/runner/run-test`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileName })
        });
        
        const data = await response.json();
        
        if (data.success) {
            const status = data.result.passed ? 'success-message' : 'error-message';
            const statusText = data.result.passed ? 'PASSED ✅' : 'FAILED ❌';
            
            let html = `<div class="${status}">Test ${statusText}</div>`;
            html += `<pre>Run ID: ${data.result.runId}\n`;
            html += `Exit Code: ${data.result.exitCode}\n`;
            html += `Timestamp: ${new Date(data.result.timestamp).toLocaleString()}\n\n`;
            if (data.result.output) {
                html += `Output:\n${escapeHtml(data.result.output)}\n`;
            }
            if (data.result.errorOutput) {
                html += `\nErrors:\n${escapeHtml(data.result.errorOutput)}`;
            }
            html += `</pre>`;
            
            output.innerHTML = html;
        } else {
            output.innerHTML = `<div class="error-message">Error: ${data.error}</div>`;
        }
    } catch (error) {
        output.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
    }
}

async function runAllTests() {
    const output = document.getElementById('runnerOutput');
    output.innerHTML = '<div class="info-message">Running all tests...</div>';
    
    try {
        const response = await fetch(`${API_BASE}/runner/run-all`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        
        const data = await response.json();
        
        if (data.success) {
            const status = data.result.passed ? 'success-message' : 'error-message';
            const statusText = data.result.passed ? 'PASSED ✅' : 'FAILED ❌';
            
            let html = `<div class="${status}">All Tests ${statusText}</div>`;
            html += `<pre>Run ID: ${data.result.runId}\n`;
            html += `Exit Code: ${data.result.exitCode}\n`;
            html += `Timestamp: ${new Date(data.result.timestamp).toLocaleString()}\n\n`;
            if (data.result.output) {
                html += `Output:\n${escapeHtml(data.result.output)}\n`;
            }
            if (data.result.errorOutput) {
                html += `\nErrors:\n${escapeHtml(data.result.errorOutput)}`;
            }
            html += `</pre>`;
            
            output.innerHTML = html;
        } else {
            output.innerHTML = `<div class="error-message">Error: ${data.error}</div>`;
        }
    } catch (error) {
        output.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
    }
}

async function healTest(fileName) {
    const output = document.getElementById('runnerOutput');
    output.innerHTML = `<div class="info-message">Healing test: ${fileName}...</div>`;
    
    try {
        const response = await fetch(`${API_BASE}/runner/heal-test`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileName })
        });
        
        const data = await response.json();
        
        if (data.success) {
            let html = `<div class="success-message">${data.message}</div>`;
            html += `<p><strong>Model Used:</strong> ${data.model}</p>`;
            html += `<p><strong>Healed File:</strong> ${data.healedFileName}</p>`;
            html += `<h3>Original Code:</h3><pre>${escapeHtml(data.originalCode)}</pre>`;
            html += `<h3>Healed Code:</h3><pre>${escapeHtml(data.healedCode)}</pre>`;
            output.innerHTML = html;
        } else {
            output.innerHTML = `<div class="error-message">Error: ${data.error}</div>`;
        }
    } catch (error) {
        output.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
    }
}

// REPORTS FUNCTIONS
async function loadReports() {
    const reportsList = document.getElementById('reportsList');
    reportsList.innerHTML = '<div class="info-message">Loading reports...</div>';
    
    try {
        const response = await fetch(`${API_BASE}/report/reports`);
        const data = await response.json();
        
        if (data.success) {
            if (data.reports.length === 0) {
                reportsList.innerHTML = '';
            } else {
                reportsList.innerHTML = data.reports.map(report => {
                    const statusClass = report.passed ? 'passed' : 'failed';
                    const statusText = report.passed ? 'PASSED' : 'FAILED';
                    
                    return `
                        <div class="report-card ${statusClass}">
                            <h3>
                                ${escapeHtml(report.fileName)}
                                <span class="status ${statusClass}">${statusText}</span>
                            </h3>
                            <p><strong>Run ID:</strong> ${escapeHtml(report.runId)}</p>
                            <p><strong>Date:</strong> ${new Date(report.timestamp).toLocaleString()}</p>
                            <p><strong>Exit Code:</strong> ${report.exitCode}</p>
                            <div class="actions">
                                <button onclick="viewReport('${escapeHtml(report.runId)}')" class="btn btn-info">View Details</button>
                                <button onclick="generateJiraTicket('${escapeHtml(report.runId)}')" class="btn btn-primary">Generate JIRA Ticket</button>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        } else {
            reportsList.innerHTML = `<div class="error-message">Error: ${data.error}</div>`;
        }
    } catch (error) {
        reportsList.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
    }
}

async function viewReport(runId) {
    const reportDetails = document.getElementById('reportDetails');
    reportDetails.innerHTML = '<div class="info-message">Loading report details...</div>';
    
    try {
        const response = await fetch(`${API_BASE}/report/reports/${runId}`);
        const data = await response.json();
        
        if (data.success) {
            const report = data.report;
            const statusClass = report.passed ? 'success-message' : 'error-message';
            const statusText = report.passed ? 'PASSED ✅' : 'FAILED ❌';
            
            let html = `<div class="section">`;
            html += `<h2>Report Details</h2>`;
            html += `<div class="${statusClass}">Status: ${statusText}</div>`;
            html += `<p><strong>Run ID:</strong> ${escapeHtml(report.runId)}</p>`;
            html += `<p><strong>Test File:</strong> ${escapeHtml(report.fileName)}</p>`;
            html += `<p><strong>Date:</strong> ${new Date(report.timestamp).toLocaleString()}</p>`;
            html += `<p><strong>Exit Code:</strong> ${report.exitCode}</p>`;
            
            if (report.output) {
                html += `<h3>Output:</h3><pre>${escapeHtml(report.output)}</pre>`;
            }
            
            if (report.errorOutput) {
                html += `<h3>Error Output:</h3><pre>${escapeHtml(report.errorOutput)}</pre>`;
            }
            
            html += `</div>`;
            
            reportDetails.innerHTML = html;
            reportDetails.scrollIntoView({ behavior: 'smooth' });
        } else {
            reportDetails.innerHTML = `<div class="error-message">Error: ${data.error}</div>`;
        }
    } catch (error) {
        reportDetails.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
    }
}

async function generateJiraTicket(runId) {
    const reportDetails = document.getElementById('reportDetails');
    reportDetails.innerHTML = '<div class="info-message">Generating JIRA ticket markdown...</div>';
    
    try {
        const response = await fetch(`${API_BASE}/report/generate-jira-ticket`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ runId })
        });
        
        const data = await response.json();
        
        if (data.success) {
            let html = `<div class="section">`;
            html += `<h2>JIRA Ticket Markdown</h2>`;
            html += `<button onclick="copyToClipboard('jira-markdown')" class="btn btn-primary">Copy to Clipboard</button>`;
            html += `<pre id="jira-markdown">${escapeHtml(data.markdown)}</pre>`;
            html += `</div>`;
            
            reportDetails.innerHTML = html;
            reportDetails.scrollIntoView({ behavior: 'smooth' });
        } else {
            reportDetails.innerHTML = `<div class="error-message">Error: ${data.error}</div>`;
        }
    } catch (error) {
        reportDetails.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
    }
}

// UTILITY FUNCTIONS
function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return String(text).replace(/[&<>"']/g, m => map[m]);
}

function copyToClipboard(elementId) {
    const element = document.getElementById(elementId);
    const text = element.textContent;
    
    navigator.clipboard.writeText(text).then(() => {
        alert('Copied to clipboard!');
    }).catch(err => {
        console.error('Failed to copy: ', err);
    });
}

function applyFixedCode() {
    if (window.fixedCodeBuffer) {
        document.getElementById('testCode').value = window.fixedCodeBuffer;
        document.getElementById('recorderOutput').innerHTML = '<div class="success-message">Fixed code applied! You can now save or test it again.</div>';
        window.fixedCodeBuffer = null;
    }
}
