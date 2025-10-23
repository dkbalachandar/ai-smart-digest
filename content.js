console.log("🧠 AI Smart Digest content script loaded.");

// -------------------- Show Notebook --------------------
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "ai-smart-digest-show-notebook") {
    chrome.storage.local.get({ notebook: [] }, (data) => {
      showNotebook(data.notebook);
    });
  }
});

// -------------------- Summarize Text --------------------
chrome.runtime.onMessage.addListener(async (msg, sender, sendResponse) => {
  if (msg?.type === "summarize-text") {
    console.log("🤖 Received summarize-text message in content.js");
    console.log("📄 Text to summarize:", msg.text?.slice(0, 100));

    // Show progress
    const progress = showProgress();

    const summary = await runSummarization(msg.text);

    // Hide progress
    if (progress) progress.remove();

    showSavedSummary(summary);

    sendResponse({ success: true, summary });
  }

  // Handle popup summarize request
  if (msg?.action === "summarize") {
    console.log("🤖 Received summarize request from popup");

    // Show progress
    const progress = showProgress();

    try {
      // Better text extraction - try multiple methods
      let text = "";

      // First try selected text
      const selectedText = window.getSelection()?.toString().trim();
      if (selectedText && selectedText.length > 50) {
        text = selectedText;
      } else {
        // Try to get main content more intelligently
        const contentSelectors = [
          'article',
          '[role="main"]',
          '.content',
          '.post-content',
          '.entry-content',
          '.article-body',
          'main',
          '#content',
          '.main-content'
        ];

        let contentElement = null;
        for (const selector of contentSelectors) {
          contentElement = document.querySelector(selector);
          if (contentElement) break;
        }

        if (contentElement) {
          text = contentElement.innerText || contentElement.textContent || "";
        } else {
          // Fallback to body but filter out navigation, ads, etc.
          const elementsToExclude = document.querySelectorAll('nav, header, footer, aside, .nav, .navigation, .sidebar, .ads, .advertisement, script, style');
          elementsToExclude.forEach(el => el.style.display = 'none');

          text = document.body.innerText || document.body.textContent || "";

          // Restore hidden elements
          elementsToExclude.forEach(el => el.style.display = '');
        }
      }

      // Clean and limit text
      text = text.trim().slice(0, 8000);

      console.log("📄 Extracted text length:", text.length);
      console.log("📄 Text preview:", text.slice(0, 200));

      if (!text || text.length < 50) {
        if (progress) progress.remove();
        sendResponse({ success: false, error: "Not enough meaningful text found on this page. Try selecting specific text first." });
        return;
      }

      const summary = await runSummarization(text);

      // Hide progress
      if (progress) progress.remove();

      // Save to storage automatically
      chrome.runtime.sendMessage({
        type: "ai-smart-digest-saved",
        summary,
        language: "auto-detected"
      });

      sendResponse({ success: true, summary });
    } catch (error) {
      console.error("❌ Summarization error:", error);
      if (progress) progress.remove();
      sendResponse({ success: false, error: error.message });
    }
  }

  return true; // allow async
});

// -------------------- Show Saved Summary --------------------
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "ai-smart-digest-saved" && msg.summary) {
    showSavedSummary(msg.summary);
  }
});

async function runSummarization(text) {
  console.log("🔍 Checking Summarizer API availability...");

  if (!("Summarizer" in self)) {
    console.warn("❌ Summarizer API not found in self");
    throw new Error("Chrome Built-in AI Summarizer not available. Please enable AI features in Chrome settings.");
  }

  try {
    console.log("🤖 Creating summarizer...");
    const summarizer = await Summarizer.create({
      type: "key-points",
      format: "plain-text",
      length: "medium"
    });

    console.log("📝 Running summarization...");
    const result = await summarizer.summarize(text);

    console.log("✅ Summarization complete:", result.slice(0, 100));
    summarizer.destroy();

    return result;
  } catch (err) {
    console.error("❌ Summarization error:", err);

    // More specific error messages
    if (err.message.includes("not available")) {
      throw new Error("Chrome Built-in AI is not available. Please check chrome://flags/ settings.");
    } else if (err.message.includes("quota")) {
      throw new Error("AI processing quota exceeded. Please try again later.");
    } else {
      throw new Error(`Summarization failed: ${err.message}`);
    }
  }
}

// -------------------- Progress Indicator --------------------
function showProgressIndicator() {
  // Remove existing progress modal
  const existing = document.getElementById("aiSmartDigestProgress");
  if (existing) existing.remove();

  const modal = document.createElement("div");
  modal.id = "aiSmartDigestProgress";
  Object.assign(modal.style, {
    position: "fixed",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    background: "rgba(255, 255, 255, 0.95)",
    border: "2px solid #667eea",
    borderRadius: "12px",
    padding: "30px 40px",
    zIndex: "999999",
    fontFamily: "Arial, sans-serif",
    textAlign: "center",
    boxShadow: "0 8px 32px rgba(0,0,0,0.2)",
    backdropFilter: "blur(10px)"
  });

  modal.innerHTML = `
    <div style="font-size: 48px; margin-bottom: 16px;">🤖</div>
    <h3 style="margin: 0 0 12px 0; color: #667eea; font-size: 18px;">AI is analyzing...</h3>
    <p style="margin: 0 0 20px 0; color: #666; font-size: 14px;">
      Using Chrome Built-in AI to summarize content
    </p>
    <div style="display: flex; justify-content: center; align-items: center; gap: 4px;">
      <div class="dot" style="width: 8px; height: 8px; background: #667eea; border-radius: 50%; animation: pulse 1.5s infinite;"></div>
      <div class="dot" style="width: 8px; height: 8px; background: #667eea; border-radius: 50%; animation: pulse 1.5s infinite 0.2s;"></div>
      <div class="dot" style="width: 8px; height: 8px; background: #667eea; border-radius: 50%; animation: pulse 1.5s infinite 0.4s;"></div>
    </div>
    <style>
      @keyframes pulse {
        0%, 60%, 100% { opacity: 0.3; transform: scale(1); }
        30% { opacity: 1; transform: scale(1.2); }
      }
    </style>
  `;

  document.body.appendChild(modal);
  return modal;
}

// -------------------- Success Notification --------------------
function showSuccessNotification(message) {
  const notification = document.createElement("div");
  Object.assign(notification.style, {
    position: "fixed",
    top: "20px",
    right: "20px",
    background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
    color: "white",
    padding: "16px 24px",
    borderRadius: "8px",
    boxShadow: "0 4px 12px rgba(16, 185, 129, 0.3)",
    zIndex: "1000000",
    fontFamily: "Arial, sans-serif",
    fontSize: "14px",
    fontWeight: "500",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    animation: "slideIn 0.3s ease-out"
  });

  notification.innerHTML = `
    <span style="font-size: 18px;">✅</span>
    ${message}
    <style>
      @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
      }
    </style>
  `;

  document.body.appendChild(notification);

  // Auto remove after 3 seconds
  setTimeout(() => {
    notification.style.animation = "slideOut 0.3s ease-in forwards";
    setTimeout(() => notification.remove(), 300);
  }, 3000);
}

// -------------------- Error Message --------------------
function showErrorMessage(message) {
  const errorModal = document.createElement("div");
  Object.assign(errorModal.style, {
    position: "fixed",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    background: "#fff",
    border: "2px solid #ef4444",
    borderRadius: "12px",
    padding: "24px",
    zIndex: "999999",
    maxWidth: "400px",
    fontFamily: "Arial, sans-serif",
    textAlign: "center",
    boxShadow: "0 8px 32px rgba(239, 68, 68, 0.2)"
  });

  errorModal.innerHTML = `
    <div style="font-size: 48px; margin-bottom: 16px;">❌</div>
    <h3 style="margin: 0 0 12px 0; color: #ef4444; font-size: 18px;">Summarization Failed</h3>
    <p style="margin: 0 0 20px 0; color: #666; font-size: 14px; line-height: 1.5;">
      ${message}
    </p>
    <button id="aiSmartDigestErrorClose" 
      style="background: #ef4444; color: white; border: none; padding: 8px 16px; 
             border-radius: 6px; cursor: pointer; font-size: 14px;">
      Close
    </button>
  `;

  document.body.appendChild(errorModal);

  // Close button
  document.getElementById("aiSmartDigestErrorClose").onclick = () => errorModal.remove();

  // Auto close after 5 seconds
  setTimeout(() => errorModal.remove(), 5000);
}



// -------------------- Notebook Modal --------------------
function showNotebook(entries) {
  // Prevent duplicates
  if (document.getElementById("aiSmartDigestNotebookModal")) return;

  const modal = document.createElement("div");
  modal.id = "aiSmartDigestNotebookModal";
  Object.assign(modal.style, {
    position: "fixed",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    background: "#fff",
    border: "2px solid #2b7de9",
    borderRadius: "12px",
    boxShadow: "0 4px 24px rgba(0,0,0,0.2)",
    padding: "24px 20px",
    zIndex: "999999",
    maxWidth: "480px",
    maxHeight: "75vh",
    overflowY: "auto",
    fontFamily: "Arial, sans-serif",
  });

  let html = `
    <h2 style="margin-top:0;color:#2b7de9;font-size:18px;">
      🧠 AI Smart Digest Notebook
    </h2>
  `;

  if (!entries.length) {
    html += `<p style="color:gray;">No summaries saved yet.</p>`;
  } else {
    html += `
      <div style="margin-bottom:15px;">
        <button id="aiSmartDigestClear"
          style="background:#ff4444;color:#fff;border:none;padding:8px 16px;
          border-radius:6px;cursor:pointer;">🗑️ Clear All Entries</button>
      </div>`;

    entries.forEach(entry => {
      // Split summary into bullet points
      const points = entry.summary
        .split(/\*|\n/)          // split by '*' or newlines
        .map(p => p.trim())       // remove extra whitespace
        .filter(p => p.length);   // skip empty strings

      const summaryHtml = `<ul>${points.map(p => `<li>${p}</li>`).join("")}</ul>`;

      html += `
        <div style="background:#f8faff;padding:10px;border-radius:8px;margin-bottom:10px;">
          <small style="color:gray;">${new Date(entry.date).toLocaleString()}</small><br>
          <a href="${entry.url}" target="_blank" style="color:#2b7de9;font-size:10px;word-break:break-all;display:block;margin:4px 0;opacity:0.8;">
            ${entry.url}
          </a>
          <p style="margin:6px 0 0 0;font-size:13px;"></p>
          <div style="margin:4px 0 0 0;font-size:14px;">${summaryHtml}</div>
        </div>`;
    });
  }

  html += `
    <div style="text-align:right;">
      <button id="aiSmartDigestNotebookClose"
        style="background:#2b7de9;color:#fff;border:none;padding:8px 16px;
        border-radius:6px;cursor:pointer;margin-top:10px;">Close</button>
    </div>
  `;

  modal.innerHTML = html;
  document.body.appendChild(modal);

  // Close button + Esc key
  document.getElementById("aiSmartDigestNotebookClose").onclick = () => modal.remove();
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") modal.remove();
  });

  // Clear all entries
  if (entries.length > 0) {
    document.getElementById("aiSmartDigestClear").onclick = () => {
      if (confirm("Clear all notebook entries? This cannot be undone.")) {
        chrome.storage.local.set({ notebook: [] }, () => {
          modal.remove();
          showNotebook([]); // Refresh modal content
        });
      }
    };
  }
}

// -------------------- Saved Summary Popup --------------------
function showSavedSummary(summary) {
  // Remove old modal if exists
  const existing = document.getElementById("aiSmartDigestSavedModal");
  if (existing) existing.remove();

  const modal = document.createElement("div");
  modal.id = "aiSmartDigestSavedModal";
  Object.assign(modal.style, {
    position: "fixed",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    background: "#fff",
    border: "2px solid #2b7de9",
    borderRadius: "12px",
    padding: "24px 20px",
    zIndex: "999999",
    maxWidth: "400px",
    fontFamily: "Arial, sans-serif"
  });

  // Convert summary into a list
  const points = summary
    .split(/\*|\n/)          // split by '*' or newline
    .map(p => p.trim())       // trim whitespace
    .filter(p => p.length);   // remove empty strings

  const summaryHtml = `<ul>${points.map(p => `<li>${p}</li>`).join("")}</ul>`;

  modal.innerHTML = `
  <h2 style="margin-top:0;color:#2b7de9;font-size:18px;">🧠 Summary</h2>
  <div style="margin:12px 0 18px 0;font-size:15px;">${summaryHtml}</div>
  <button id="aiSmartDigestSave" 
    style="background:#2b7de9;color:#fff;border:none;padding:8px 16px;border-radius:6px;cursor:pointer;">Save to Notebook</button>
  <button id="aiSmartDigestClose"
    style="background:#999;color:#fff;border:none;padding:8px 16px;border-radius:6px;cursor:pointer;margin-left:10px;">Close</button>
`;

  document.body.appendChild(modal);


  // Close modal
  document.getElementById("aiSmartDigestClose").onclick = () => modal.remove();

  // Save only if user clicks
  document.getElementById("aiSmartDigestSave").onclick = () => {
    // Send the summary to background.js to store it
    chrome.runtime.sendMessage({ type: "ai-smart-digest-saved", summary }, () => {
      // Optional callback once the message is sent
      console.log("✅ Summary sent to background for saving.");
    });

    // Show a quick confirmation to the user
    // Show a "Saved" notice in the center of the page
    const savedNotice = document.createElement("div");
    Object.assign(savedNotice.style, {
      position: "fixed",
      top: "50%",
      left: "50%",
      transform: "translate(-50%, -50%)",
      background: "#2b7de9",
      color: "#fff",
      padding: "16px 24px",
      borderRadius: "12px",
      boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
      zIndex: "1000000",
      fontFamily: "Arial, sans-serif",
      fontSize: "16px",
      textAlign: "center",
    });
    savedNotice.textContent = "✅ Summary saved!";
    document.body.appendChild(savedNotice);

    // Remove both modal and notice after 1.5 seconds
    setTimeout(() => {
      const modal = document.getElementById("aiSmartDigestSavedModal");
      if (modal) modal.remove();

      if (savedNotice) savedNotice.remove();
    }, 1500);
  };

  // Close with Esc
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") modal.remove();
  });
}


// -------------------- Simple Progress Indicator --------------------
function showProgress() {
  // Remove existing progress
  const existing = document.getElementById("aiDigestProgress");
  if (existing) existing.remove();

  const progress = document.createElement("div");
  progress.id = "aiDigestProgress";
  Object.assign(progress.style, {
    position: "fixed",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    background: "rgba(102, 126, 234, 0.95)",
    color: "white",
    padding: "20px 30px",
    borderRadius: "12px",
    zIndex: "999999",
    fontFamily: "Arial, sans-serif",
    fontSize: "16px",
    display: "flex",
    alignItems: "center",
    gap: "12px",
    boxShadow: "0 8px 32px rgba(0,0,0,0.3)",
    backdropFilter: "blur(10px)"
  });

  progress.innerHTML = `
    <div style="width: 20px; height: 20px; border: 3px solid rgba(255,255,255,0.3); 
                border-top: 3px solid white; border-radius: 50%; 
                animation: spin 1s linear infinite;"></div>
    🤖 AI is summarizing...
    <style>
      @keyframes spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
      }
    </style>
  `;

  document.body.appendChild(progress);
  return progress;
}

// -------------------- Keyboard Shortcut --------------------
document.addEventListener("keydown", e => {
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "y") {
    chrome.storage.local.get({ notebook: [] }, data => {
      showNotebook(data.notebook);
    });
  }
});
