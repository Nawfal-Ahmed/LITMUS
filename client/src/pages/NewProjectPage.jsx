import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileText, FolderGit2, Upload, X } from 'lucide-react';
import { api } from '../api/client.js';
import { AppShell } from '../components/AppShell.jsx';

export function NewProjectPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [files, setFiles] = useState([]);
  const [autoIngest, setAutoIngest] = useState(true);
  const [error, setError] = useState('');
  const [step, setStep] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleFileChange = (e) => {
    const selected = Array.from(e.target.files || []);
    setFiles((prev) => [...prev, ...selected].slice(0, 10));
    e.target.value = '';
  };

  const removeFile = (index) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!repoUrl.trim() && files.length === 0) {
      setError('Provide a public GitHub repository URL or upload at least one document.');
      return;
    }

    setSubmitting(true);
    try {
      setStep('Creating project...');
      const { project } = await api.createProject({
        name: name.trim(),
        description: description.trim(),
        repoUrl: repoUrl.trim(),
      });

      if (files.length > 0) {
        setStep(`Uploading ${files.length} document(s)...`);
        await api.uploadDocuments(project.id, files);
      }

      if (autoIngest) {
        setStep('Queueing indexing job...');
        await api.startIngest(project.id);
      }

      queryClient.invalidateQueries({ queryKey: ['projects'] });
      navigate(`/projects/${project.id}`);
    } catch (err) {
      setError(err.message || 'Failed to create project');
      setSubmitting(false);
      setStep('');
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#4688BD] transition hover:text-[#304B8E]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to projects
        </Link>

        <div className="rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-7 shadow-card sm:p-9">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#4688BD]">
            Import
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-[-0.02em] text-[#1A2744]">
            New project
          </h1>
          <p className="mt-1 text-sm text-[#5A6780]">
            Add a public GitHub repository and/or upload PDF, DOCX, or Markdown reports.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#304B8E]">
                Project name <span className="text-[#8E2A24]">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., TripIt Travel Planner"
                className="w-full rounded-lg border border-[#D1CEB5] bg-white px-3.5 py-2.5 text-sm text-[#1A2744] placeholder-[#8A94A6] outline-none transition focus:border-[#4688BD] focus:ring-2 focus:ring-[#83D7EA]/40"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#304B8E]">
                Short description <span className="font-normal text-[#697184]">(optional)</span>
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What does this project do?"
                className="w-full rounded-lg border border-[#D1CEB5] bg-white px-3.5 py-2.5 text-sm text-[#1A2744] placeholder-[#8A94A6] outline-none transition focus:border-[#4688BD] focus:ring-2 focus:ring-[#83D7EA]/40"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#304B8E]">
                <FolderGit2 className="h-3.5 w-3.5 text-[#4688BD]" />
                Public GitHub repository URL
              </label>
              <input
                type="url"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repository"
                className="w-full rounded-lg border border-[#D1CEB5] bg-white px-3.5 py-2.5 font-mono text-xs text-[#1A2744] placeholder-[#8A94A6] outline-none transition focus:border-[#4688BD] focus:ring-2 focus:ring-[#83D7EA]/40"
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#5A6780]">
                Accepts public <code className="text-[#304B8E]">https://github.com</code> URLs.
                Skips <code className="text-[#304B8E]">node_modules</code>, binaries, lock files,
                and <code className="text-[#304B8E]">.env</code>; redacts detected secrets and never
                executes imported code.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#304B8E]">
                Project report / docs{' '}
                <span className="font-normal text-[#697184]">(PDF, DOCX, MD, TXT)</span>
              </label>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#B8D4EC] bg-[#EFF5FB]/60 px-4 py-7 text-center transition hover:border-[#4688BD] hover:bg-[#EFF5FB]">
                <Upload className="mb-2 h-6 w-6 text-[#4688BD]" />
                <span className="text-xs font-semibold text-[#304B8E]">
                  Click to choose documents
                </span>
                <span className="mt-1 text-[11px] text-[#5A6780]">Up to 10 files · 20 MB each</span>
                <input
                  type="file"
                  multiple
                  accept=".pdf,.docx,.md,.markdown,.txt"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {files.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {files.map((file, idx) => (
                    <li
                      key={`${file.name}-${idx}`}
                      className="flex items-center justify-between rounded-lg border border-[#D9D7C2] bg-white px-3 py-2 text-xs"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-[#1A2744]">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-[#4688BD]" />
                        <span className="truncate font-medium">{file.name}</span>
                        <span className="shrink-0 font-mono text-[11px] text-[#697184]">
                          {(file.size / 1024).toFixed(1)} KB
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => removeFile(idx)}
                        className="rounded p-0.5 text-[#697184] hover:bg-[#FCECEB] hover:text-[#8E2A24]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[#3D4860]">
              <input
                type="checkbox"
                checked={autoIngest}
                onChange={(e) => setAutoIngest(e.target.checked)}
                className="h-4 w-4 rounded border-[#B8D4EC] text-[#304B8E] focus:ring-[#4688BD]"
              />
              Start indexing immediately after creating the project
            </label>

            {error && (
              <div className="rounded-lg border border-[#E9B7B4] bg-[#FCECEB] px-3 py-2 text-xs font-medium text-[#8E2A24]">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 border-t border-[#E3E1CC] pt-4">
              <Link
                to="/"
                className="rounded-lg border border-[#D1CEB5] bg-white px-4 py-2 text-xs font-semibold text-[#304B8E] hover:bg-[#F7F6EC]"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#304B8E] px-5 py-2 text-xs font-semibold text-[#FCFBF6] shadow-card transition hover:bg-[#24396E] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? step || 'Creating...' : 'Create project'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
