// Tiện ích tệp dùng chung cho minh chứng và ảnh đại diện.
import { api } from './api.mjs';

// Giới hạn mặc định khi chưa tải được chính sách từ máy chủ (khớp StorageOptions ở backend).
export const DEFAULT_POLICY = {
  maxFileBytes: 10 * 1024 * 1024,
  maxFilesPerTask: 20,
  maxBytesPerTask: 50 * 1024 * 1024,
  allowedExtensions: ['.csv', '.doc', '.docx', '.gif', '.jpeg', '.jpg', '.pdf', '.png', '.ppt', '.pptx', '.txt', '.webp', '.xls', '.xlsx', '.zip'],
  avatarMaxBytes: 2 * 1024 * 1024,
  avatarExtensions: ['.png', '.jpg', '.jpeg', '.gif', '.webp'],
};

let policyPromise = null;

// Lấy chính sách tải tệp một lần cho cả phiên làm việc.
export function loadFilePolicy() {
  if (!policyPromise) {
    policyPromise = api.get('/attachments/policy')
      .then((policy) => ({ ...DEFAULT_POLICY, ...policy }))
      .catch(() => {
        policyPromise = null;
        return DEFAULT_POLICY;
      });
  }
  return policyPromise;
}

export function humanSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function extensionOf(name) {
  const index = (name ?? '').lastIndexOf('.');
  return index < 0 ? '' : name.slice(index).toLowerCase();
}

// Kiểm tra nhanh ở trình duyệt. Máy chủ vẫn kiểm tra lại đầy đủ (kể cả nội dung tệp).
export function checkFile(file, { maxBytes, extensions }) {
  const ext = extensionOf(file.name);
  if (!extensions.includes(ext)) {
    return `“${file.name}”: loại tệp không được phép. Chỉ nhận ${extensions.join(', ')}.`;
  }
  if (file.size === 0) return `“${file.name}”: tệp rỗng.`;
  if (file.size > maxBytes) return `“${file.name}”: vượt quá giới hạn ${humanSize(maxBytes)}.`;
  return '';
}

// Đọc tệp thành base64 (không gồm tiền tố data:), dùng FileReader để không tràn bộ nhớ/stack.
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Không đọc được tệp “${file.name}”.`));
    reader.onload = () => {
      const text = String(reader.result ?? '');
      resolve(text.slice(text.indexOf(',') + 1));
    };
    reader.readAsDataURL(file);
  });
}
