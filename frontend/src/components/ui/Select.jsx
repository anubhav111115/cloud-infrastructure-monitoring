// src/components/ui/Select.jsx
// Simple reusable Select (dropdown) component styled with Tailwind CSS.
import React from 'react';

export default function Select({ label, options = [], value, onChange, className, placeholder }) {
  return (
    <div className={className ? `${className} flex flex-col` : 'flex flex-col'}>
      {label && (
        <label className="text-xs font-medium text-slate-600 mb-1">{label}</label>
      )}
      <select
        className="px-3 py-2 border border-slate-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
        value={value}
        onChange={onChange}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
