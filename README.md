# Aurora Reader (PWA)
App đọc nội dung **offline**: Markdown/HTML/TXT/PDF. Lưu tiến độ đọc, tìm kiếm toàn văn, điều chỉnh font/giãn dòng, TTS, chế độ **E‑ink**.

## Sử dụng nhanh
1) Mở `index.html` trực tiếp (Chrome/Edge/Arc). Hoặc host static (GitHub Pages).
2) Bấm **Nhập tệp** để thêm `.md .txt .html .pdf` (lưu trong IndexedDB).
3) Cài PWA: Add to Home Screen (Android) / Install (Desktop).
4) Đọc → tự lưu tiến độ. TTS đọc đoạn bôi đen hoặc toàn trang.

## Dev / Build APK
- Đóng gói Android: dùng **Capacitor** (`npx cap add android`) hoặc **PWA2APK**.
- Desktop offline: Tauri/Electron (tải file local).

## Nâng cấp đề xuất
- OPDS/Calibre import, tag, xóa, export highlights, EPUB via epub.js, PDF via pdf.js, sync WebDAV.
