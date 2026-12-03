const MTRX_SERVER = "https://description-inline-unsubscribe-two.trycloudflare.com";
const MTRX_API_KEY = "MTRX-SEC-2026-KEY";
const COLLECTION = "bookshare_books";

const booksGrid = document.getElementById("booksGrid");
const emptyState = document.getElementById("emptyState");
const searchInput = document.getElementById("searchInput");
const categoryFilter = document.getElementById("categoryFilter");

const uploadModal = document.getElementById("uploadModal");
const openUploadBtn = document.getElementById("openUploadBtn");
const closeUploadModal = document.getElementById("closeUploadModal");
const cancelUploadBtn = document.getElementById("cancelUploadBtn");
const uploadForm = document.getElementById("uploadForm");
const uploadStatus = document.getElementById("uploadStatus");

const previewModal = document.getElementById("previewModal");
const previewTitle = document.getElementById("previewTitle");
const previewFrame = document.getElementById("previewFrame");
const closePreviewModal = document.getElementById("closePreviewModal");

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1048576).toFixed(1) + " MB";
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str || "";
  return div.innerHTML;
}

async function fetchBooks() {
  const q = searchInput.value.trim().toLowerCase();
  const cat = categoryFilter.value;

  const res = await fetch(`${MTRX_SERVER}/api/db/${COLLECTION}`, {
    headers: { "X-MTRX-API-KEY": MTRX_API_KEY },
  });
  const raw = await res.json();
  const allBooks = Array.isArray(raw) ? raw : (raw.items || raw.data || raw.records || []);

  const categories = [...new Set(allBooks.map((b) => b.category).filter(Boolean))].sort();
  const filtered = allBooks.filter((b) => {
    const matchesQ =
      !q ||
      (b.title || "").toLowerCase().includes(q) ||
      (b.author || "").toLowerCase().includes(q) ||
      (b.description || "").toLowerCase().includes(q);
    const matchesCat = !cat || cat === "All" || b.category === cat;
    return matchesQ && matchesCat;
  });

  // Populate category dropdown
  const currentCat = categoryFilter.value;
  categoryFilter.innerHTML = '<option value="All">All Categories</option>';
  categories.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c;
    if (c === currentCat) opt.selected = true;
    categoryFilter.appendChild(opt);
  });

  renderBooks(filtered);
}

function renderBooks(books) {
  booksGrid.innerHTML = "";
  if (!books.length) {
    emptyState.classList.remove("hidden");
    return;
  }
  emptyState.classList.add("hidden");

  books.forEach((book) => {
    const isPdf = book.original_filename.toLowerCase().endsWith(".pdf");
    const coverHtml = book.cover_filename
      ? `<img src="/covers/${encodeURIComponent(book.cover_filename)}" alt="${escapeHtml(book.title)}" />`
      : `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`;

    const card = document.createElement("div");
    card.className = "book-card";
    card.innerHTML = `
      <div class="book-cover">${coverHtml}</div>
      <div class="book-body">
        <span class="book-category">${escapeHtml(book.category)}</span>
        <h3 class="book-title">${escapeHtml(book.title)}</h3>
        <p class="book-author">by ${escapeHtml(book.author)}</p>
        <p class="book-desc">${escapeHtml(book.description || "No description provided.")}</p>
        <div class="book-meta">
          <span>${formatBytes(book.file_size)}</span>
          <span>${book.downloads} downloads</span>
        </div>
        <div class="book-actions">
          ${
            isPdf
              ? `<button class="btn btn-secondary preview-btn" data-id="${book.id}" data-title="${escapeHtml(book.title)}">Preview</button>`
              : ""
          }
          <a class="btn btn-primary download-btn" href="/api/books/${book.id}/download" download>Download</a>
        </div>
      </div>
    `;
    booksGrid.appendChild(card);
  });

  document.querySelectorAll(".preview-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      previewTitle.textContent = btn.dataset.title;
      previewFrame.src = `/api/books/${btn.dataset.id}/preview`;
      previewModal.classList.remove("hidden");
    });
  });

  document.querySelectorAll(".download-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setTimeout(fetchBooks, 800);
    });
  });
}

// Modal controls
openUploadBtn.addEventListener("click", () => {
  uploadStatus.classList.add("hidden");
  uploadModal.classList.remove("hidden");
});

[closeUploadModal, cancelUploadBtn].forEach((el) =>
  el.addEventListener("click", () => uploadModal.classList.add("hidden"))
);

closePreviewModal.addEventListener("click", () => {
  previewModal.classList.add("hidden");
  previewFrame.src = "";
});

uploadForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  uploadStatus.classList.add("hidden");

  const formData = new FormData(uploadForm);
  const submitBtn = document.getElementById("submitUploadBtn");
  submitBtn.disabled = true;
  submitBtn.textContent = "Uploading...";

  try {
    const payload = {
      title: formData.get("title"),
      author: formData.get("author"),
      category: formData.get("category"),
      description: formData.get("description") || "",
      original_filename: formData.get("book_file")?.name || "book.pdf",
      file_size: formData.get("book_file")?.size || 0,
      downloads: 0,
    };
    const res = await fetch(`${MTRX_SERVER}/api/db/${COLLECTION}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-MTRX-API-KEY": MTRX_API_KEY,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || data.error || "Upload failed");
    }
    uploadStatus.textContent = "Book uploaded successfully!";
    uploadStatus.className = "status-msg success";
    uploadForm.reset();
    await fetchBooks();
    setTimeout(() => uploadModal.classList.add("hidden"), 900);
  } catch (err) {
    uploadStatus.textContent = err.message;
    uploadStatus.className = "status-msg error";
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Upload Book";
  }
});

const libraryView = document.getElementById("libraryView");
const aboutView = document.getElementById("aboutView");
const navLinks = document.querySelectorAll(".nav-link");

navLinks.forEach((btn) => {
  btn.addEventListener("click", () => {
    navLinks.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const target = btn.dataset.view;
    if (target === "about") {
      libraryView.classList.add("hidden");
      aboutView.classList.remove("hidden");
    } else {
      aboutView.classList.add("hidden");
      libraryView.classList.remove("hidden");
    }
  });
});

let searchTimer;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(fetchBooks, 250);
});

categoryFilter.addEventListener("change", fetchBooks);

fetchBooks();
