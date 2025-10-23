console.log("🧠 AI Smart Digest background script loaded.");

// -------------------- Context Menu --------------------
function createContextMenu() {
  chrome.contextMenus.removeAll(() => {
    if (chrome.runtime.lastError) {
      console.error("⚠️ ContextMenus.removeAll error:", chrome.runtime.lastError.message);
      return;
    }
    
    console.log("✅ Old context menus cleared.");
    console.log("🛠️ Creating AI Smart Digest menu...");

    try {
      // Parent menu
      chrome.contextMenus.create({
        id: "aiSmartDigest",
        title: "AI Smart Digest",
        contexts: ["page", "selection"]
      }, () => {
        if (chrome.runtime.lastError) {
          console.error("❌ Error creating parent menu:", chrome.runtime.lastError.message);
          return;
        }
        
        // Summarize submenu
        chrome.contextMenus.create({
          id: "summarizePage",
          parentId: "aiSmartDigest",
          title: "📝 Summarize Text",
          contexts: ["page", "selection"]
        }, () => {
          if (chrome.runtime.lastError) {
            console.error("❌ Error creating summarize menu:", chrome.runtime.lastError.message);
          }
        });

        // View notebook submenu
        chrome.contextMenus.create({
          id: "viewNotebook",
          parentId: "aiSmartDigest",
          title: "📒 View Notebook",
          contexts: ["page"]
        }, () => {
          if (chrome.runtime.lastError) {
            console.error("❌ Error creating notebook menu:", chrome.runtime.lastError.message);
          } else {
            console.log("✅ Context menus created successfully");
          }
        });
      });
    } catch (error) {
      console.error("❌ Error in createContextMenu:", error);
    }
  });
}

// Track if menus are already created
let menusCreated = false;

// -------------------- Startup --------------------
chrome.runtime.onInstalled.addListener((details) => {
  console.log("🚀 Extension installed/updated:", details.reason);
  if (!menusCreated) {
    createContextMenu();
    menusCreated = true;
  }
});

chrome.runtime.onStartup.addListener(() => {
  console.log("🚀 Chrome startup detected");
  if (!menusCreated) {
    createContextMenu();
    menusCreated = true;
  }
});

// -------------------- Message Handler for Saving Summaries --------------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "ai-smart-digest-saved" && msg.summary) {
    // Save the summary to storage
    chrome.storage.local.get({ notebook: [] }, (data) => {
      if (chrome.runtime.lastError) {
        console.error("❌ Storage error:", chrome.runtime.lastError);
        return;
      }

      const notebook = data.notebook || [];
      notebook.unshift({
        date: Date.now(),
        url: sender.tab?.url || "unknown",
        language: msg.language || "unknown",
        summary: msg.summary
      });

      chrome.storage.local.set({ notebook }, () => {
        if (chrome.runtime.lastError) {
          console.error("❌ Failed to save summary:", chrome.runtime.lastError);
        } else {
          console.log("✅ Summary saved to notebook.");
        }
      });
    });
  }
});

// -------------------- Summarization with AI API --------------------
async function summarizeText(text, tab) {
  console.log("🤖 Starting summarization in background...");

  // Check if Summarizer API is available
  if (!self.ai || !self.ai.summarizer) {
    console.error("❌ Summarizer API not available in this browser.");
    // Show notification to user
    chrome.notifications.create({
      type: "basic",
      iconUrl: "icon.png",
      title: "AI Smart Digest",
      message: "Summarizer API not supported in this browser. Please use Chrome with AI features enabled."
    });
    return;
  }

  try {
    const summarizer = await self.ai.summarizer.create({
      type: "key-points",
      format: "plain-text",
      length: "medium"
    });

    const summary = await summarizer.summarize(text);
    summarizer.destroy();

    console.log("📝 Summary generated:", summary);

    // Save to storage
    chrome.storage.local.get({ notebook: [] }, (data) => {
      if (chrome.runtime.lastError) {
        console.error("❌ Storage error:", chrome.runtime.lastError);
        return;
      }

      const notebook = data.notebook || [];
      notebook.unshift({
        date: Date.now(),
        url: tab.url || "unknown",
        language: "unknown", // We can add language detection if needed
        summary: summary
      });

      chrome.storage.local.set({ notebook }, () => {
        if (chrome.runtime.lastError) {
          console.error("❌ Failed to save summary:", chrome.runtime.lastError);
        } else {
          console.log("✅ Summary saved to notebook.");
          // Show success notification
          chrome.notifications.create({
            type: "basic",
            iconUrl: "icon.png",
            title: "AI Smart Digest",
            message: "Summary saved! Right-click and select 'View Notebook' to see it."
          });
        }
      });
    });

  } catch (err) {
    console.error("❌ Error using Summarizer API:", err);
    chrome.notifications.create({
      type: "basic",
      iconUrl: "icon.png",
      title: "AI Smart Digest Error",
      message: `Summarization failed: ${err.message}`
    });
  }
}

// -------------------- Context Menu Click Handler --------------------
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;

  // ---------- Summarize Text ----------
  if (info.menuItemId === "summarizePage") {
    try {
      // Show initial notification
      chrome.notifications.create({
        type: "basic",
        iconUrl: "icons/icon48.png",
        title: "AI Smart Digest",
        message: "🤖 Starting AI analysis..."
      });

      // Get selected or page text
      const [{ result: text }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => window.getSelection()?.toString().trim() || document.body.innerText.slice(0, 8000)
      });

      if (!text || text.trim().length < 10) {
        chrome.notifications.create({
          type: "basic",
          iconUrl: "icons/icon48.png",
          title: "AI Smart Digest",
          message: "❌ Not enough text to summarize on this page."
        });
        return;
      }

      // ✅ Try to send message first
      try {
        const response = await chrome.tabs.sendMessage(tab.id, { type: "summarize-text", text });
        console.log("✅ Message sent to existing content script.");
        
        if (response?.success) {
          chrome.notifications.create({
            type: "basic",
            iconUrl: "icons/icon48.png",
            title: "AI Smart Digest",
            message: "✅ Summary completed and saved!"
          });
        }
      } catch (sendErr) {
        // ❌ If no content script, inject and resend
        console.warn("⚠️ Content script not found, injecting 'content.js'...");
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content.js"]
        });
        const response = await chrome.tabs.sendMessage(tab.id, { type: "summarize-text", text });
        console.log("✅ 'content.js' injected and message sent.");
        
        if (response?.success) {
          chrome.notifications.create({
            type: "basic",
            iconUrl: "icons/icon48.png",
            title: "AI Smart Digest",
            message: "✅ Summary completed and saved!"
          });
        }
      }
    } catch (err) {
      console.error("❌ Error executing summarization script:", err);
      chrome.notifications.create({
        type: "basic",
        iconUrl: "icons/icon48.png",
        title: "AI Smart Digest Error",
        message: `❌ Summarization failed: ${err.message}`
      });
    }
  }


  // ---------- View Notebook ----------
  else if (info.menuItemId === "viewNotebook") {
    try {
      // Try to send the message first
      await chrome.tabs.sendMessage(tab.id, { type: "ai-smart-digest-show-notebook" });
    } catch (sendErr) {
      // Content script not found, inject it
      console.warn("⚠️ Content script not found, injecting 'content.js'...");
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content.js"]
        });
        // Now send the message
        await chrome.tabs.sendMessage(tab.id, { type: "ai-smart-digest-show-notebook" });
        console.log("✅ 'content.js' injected and message sent.");
      } catch (injectErr) {
        console.error("❌ Could not inject content script:", injectErr);
      }
    }
  }
});