console.log("📒 AI Smart Digest popup loaded.");

// -------------------- Load and Display Notebook --------------------
function loadNotebook() {
  chrome.storage.local.get({ notebook: [] }, (data) => {
    // Added error handling
    if (chrome.runtime.lastError) {
      console.error("❌ Storage error:", chrome.runtime.lastError);
      const container = document.getElementById("entries");
      container.innerHTML = '<p style="color: red;">Error loading notebook.</p>';
      return;
    }

    console.log("📚 Loaded notebook entries:", data.notebook);
    const container = document.getElementById("entries");
    container.textContent = "";

    if (!Array.isArray(data.notebook) || data.notebook.length === 0) {
      const emptyState = document.createElement("div");
      emptyState.style.textAlign = "center";
      emptyState.style.padding = "40px 20px";
      emptyState.style.color = "#666";
      
      emptyState.innerHTML = `
        <div style="font-size: 48px; margin-bottom: 16px;">🤖</div>
        <h3 style="margin: 0 0 12px 0; color: #333;">No summaries yet!</h3>
        <p style="margin: 0 0 20px 0; line-height: 1.5;">
          Click "✨ Summarize Current Page" above or right-click on any page and select 
          <strong>AI Smart Digest > Summarize Text</strong> to get started.
        </p>
        <div style="background: #f0f9ff; padding: 12px; border-radius: 8px; font-size: 12px;">
          ⚡ Powered by Chrome's Built-in AI - Private & Offline
        </div>
      `;
      
      container.appendChild(emptyState);
      return;
    }

    data.notebook.forEach((entry, index) => {
      console.log(`📄 Displaying entry ${index + 1}:`, entry);
      const div = document.createElement("div");
      div.className = "entry";

      // Date
      const small = document.createElement("small");
      small.textContent = new Date(entry.date).toLocaleString();
      small.style.color = "#999";

      // URL - truncated and styled
      const a = document.createElement("a");
      a.href = entry.url || "#";
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      
      // Truncate URL for display
      let displayUrl = entry.url || "(no url)";
      if (displayUrl.length > 60) {
        displayUrl = displayUrl.substring(0, 57) + "...";
      }
      a.textContent = displayUrl;
      a.title = entry.url; // Show full URL on hover

      // Language and AI info
      const infoDiv = document.createElement("div");
      infoDiv.style.display = "flex";
      infoDiv.style.gap = "15px";
      infoDiv.style.fontSize = "0.85em";
      infoDiv.style.color = "#666";
      infoDiv.style.marginBottom = "8px";
      
      const langSpan = document.createElement("span");
      langSpan.innerHTML = `🌐 <b>Language:</b> ${entry.language || "Auto-detected"}`;
      
      const aiSpan = document.createElement("span");
      aiSpan.innerHTML = `⚡ <b>AI:</b> Chrome Built-in`;
      
      infoDiv.appendChild(langSpan);
      infoDiv.appendChild(aiSpan);

      // Summary
      const summaryP = document.createElement("p");
      summaryP.textContent = entry.summary || "(no summary)";
      summaryP.style.marginTop = "10px";
      summaryP.style.lineHeight = "1.6";

      // Delete button - properly styled and visible
      const deleteBtn = document.createElement("button");
      deleteBtn.className = "delete-btn";
      deleteBtn.innerHTML = "🗑️ Delete";
      deleteBtn.addEventListener("click", (e) => {
        e.stopPropagation(); // Prevent any parent click events
        if (confirm("Are you sure you want to delete this summary?")) {
          deleteEntry(index);
        }
      });

      div.appendChild(small);
      div.appendChild(a);
      div.appendChild(infoDiv);
      div.appendChild(summaryP);
      div.appendChild(deleteBtn);

      container.appendChild(div);
    });
  });
}

// -------------------- Delete Entry --------------------
function deleteEntry(index) {
  chrome.storage.local.get({ notebook: [] }, (data) => {
    if (chrome.runtime.lastError) {
      console.error("❌ Storage error:", chrome.runtime.lastError);
      return;
    }

    const notebook = data.notebook || [];
    notebook.splice(index, 1);

    chrome.storage.local.set({ notebook }, () => {
      if (chrome.runtime.lastError) {
        console.error("❌ Failed to delete entry:", chrome.runtime.lastError);
      } else {
        console.log("✅ Entry deleted.");
        loadNotebook(); // Reload the display
      }
    });
  });
}

// -------------------- Clear All --------------------
function clearAllEntries() {
  if (confirm("Are you sure you want to delete ALL summaries? This cannot be undone.")) {
    chrome.storage.local.set({ notebook: [] }, () => {
      if (chrome.runtime.lastError) {
        console.error("❌ Failed to clear notebook:", chrome.runtime.lastError);
      } else {
        console.log("✅ All entries cleared.");
        loadNotebook();
      }
    });
  }
}

// -------------------- Status Display --------------------
function showStatus(message, type = 'info') {
  const statusEl = document.getElementById('status');
  statusEl.textContent = message;
  statusEl.className = `status show ${type}`;
  
  if (type !== 'error') {
    setTimeout(() => {
      statusEl.classList.remove('show');
    }, 3000);
  }
}

// -------------------- Summarize Current Page --------------------
async function summarizeCurrentPage() {
  try {
    showStatus('🤖 AI is analyzing the page...', 'info');
    
    // Get current tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    // Check if we can access the tab
    if (!tab || !tab.id) {
      showStatus('❌ Cannot access current tab.', 'error');
      return;
    }
    
    console.log('📍 Current tab:', tab.url);
    
    // Send message to content script to summarize
    chrome.tabs.sendMessage(tab.id, { action: 'summarize' }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('❌ Runtime error:', chrome.runtime.lastError);
        
        // Try to inject content script and retry
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        }, () => {
          if (chrome.runtime.lastError) {
            showStatus('❌ Cannot access this page. Try a different website.', 'error');
            return;
          }
          
          // Retry after injection
          setTimeout(() => {
            chrome.tabs.sendMessage(tab.id, { action: 'summarize' }, (retryResponse) => {
              if (chrome.runtime.lastError) {
                showStatus('❌ Page access blocked. Try refreshing and try again.', 'error');
                return;
              }
              
              if (retryResponse && retryResponse.success) {
                showStatus('✅ Page summarized successfully!', 'success');
                loadNotebook();
              } else {
                showStatus('❌ ' + (retryResponse?.error || 'Summarization failed'), 'error');
              }
            });
          }, 500);
        });
        return;
      }
      
      if (response && response.success) {
        showStatus('✅ Page summarized successfully!', 'success');
        loadNotebook(); // Refresh the display
      } else {
        const errorMsg = response?.error || 'Unknown error occurred';
        console.error('❌ Summarization failed:', errorMsg);
        showStatus('❌ ' + errorMsg, 'error');
      }
    });
  } catch (error) {
    console.error('❌ Error summarizing page:', error);
    showStatus('❌ Error: ' + error.message, 'error');
  }
}

// -------------------- Event Listeners --------------------
document.getElementById("summarizeNow").addEventListener("click", summarizeCurrentPage);

document.getElementById("refresh").addEventListener("click", () => {
  console.log("🔄 Refreshing notebook...");
  loadNotebook();
});

document.getElementById("clearAll")?.addEventListener("click", clearAllEntries);

// -------------------- Initialize --------------------
loadNotebook();

// Listen for storage changes to auto-update the display
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === "local" && changes.notebook) {
    console.log("📢 Notebook updated, reloading...");
    loadNotebook();
  }
});