// src/components/ui/Input.jsx
// Simple reusable Input component styled with Tailwind CSS.
import React from 'react';

export default function Input({ label, placeholder, value, onChange, className, ...rest }) {
  return (
    <div className={className ? `${className} flex flex-col` : 'flex flex-col'}>
      {label && (
        <label className="text-xs font-medium text-slate-600 mb-1">{label}</label>
      )}
      <input
        className="px-3 py-2 border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        {...rest}
      />
    </div>
  );
}
