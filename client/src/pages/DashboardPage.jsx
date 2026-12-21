import React from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, FileText, FolderGit2, Layers, Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client.js';
import { AppShell } from '../components/AppShell.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function DashboardPage() {
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['projects'],
    queryFn: api.listProjects,
    refetchInterval: (query) => {
      const projects = query.state.data?.projects || [];
      return projects.some((p) => p.status === 'queued' || p.status === 'processing') ? 2500 : false;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteProject,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });

  const projects = data?.projects || [];

  const handleDelete = (e, project) => {
    e.preventDefault();
    e.stopPropagation();
    if (window.confirm(`Delete "${project.name}" along with all uploaded files and indexed data?`)) {
      deleteMutation.mutate(project.id);
    }
  };

  return (
    <AppShell>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[#D9D7C2] pb-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#4688BD]">
            Workspace
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-[-0.025em] text-[#1A2744]">
            Your projects
          </h1>
          <p className="mt-1 text-sm text-[#5A6780]">
            Import a repository and report to explore citations, mock interviews, and claim checks.
          </p>
        </div>
        <Link
          to="/projects/new"
          className="inline-flex items-center gap-2 rounded-lg bg-[#304B8E] px-4 py-2.5 text-xs font-semibold text-[#FCFBF6] shadow-card transition hover:bg-[#24396E]"
        >
          <Plus className="h-4 w-4" />
          New project
        </Link>
      </div>

      {isLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-48 animate-pulse rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6]"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-[#E9B7B4] bg-[#FCECEB] p-4 text-sm text-[#8E2A24]">
          Failed to load projects: {error.message}
        </div>
      ) : projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#C7C4AB] bg-[#FCFBF6] px-6 py-20 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#DCF4F9] text-[#304B8E] ring-1 ring-[#83D7EA]/60">
            <FolderGit2 className="h-6 w-6" />
          </div>
          <h2 className="font-display text-base font-bold text-[#1A2744]">No projects yet</h2>
          <p className="mt-1.5 max-w-sm text-sm text-[#5A6780]">
            Connect a public GitHub repo or upload a PDF, DOCX, or Markdown report to start
            preparing.
          </p>
          <Link
            to="/projects/new"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#304B8E] px-4 py-2.5 text-xs font-semibold text-[#FCFBF6] shadow-card transition hover:bg-[#24396E]"
          >
            <Plus className="h-4 w-4" />
            Create your first project
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <Link
              key={project.id}
              to={`/projects/${project.id}`}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-5 shadow-card transition hover:-translate-y-0.5 hover:border-[#4688BD] hover:shadow-lift"
            >
              {/* Subtle top brand bar */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[#304B8E] opacity-0 transition group-hover:opacity-100" />

              <div>
                <div className="flex items-start justify-between gap-3">
                  <StatusBadge status={project.status} />
                  <button
                    onClick={(e) => handleDelete(e, project)}
                    disabled={deleteMutation.isPending}
                    className="rounded-md p-1 text-[#7D879A] transition hover:bg-[#FCECEB] hover:text-[#8E2A24]"
                    title="Delete project"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <h3 className="mt-3.5 truncate font-display text-lg font-bold tracking-tight text-[#1A2744] group-hover:text-[#304B8E]">
                  {project.name}
                </h3>

                {project.repoUrl ? (
                  <p className="mt-1 truncate font-mono text-xs text-[#4688BD]">
                    {project.repoUrl.replace('https://github.com/', '')}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-[#697184]">Documents only</p>
                )}

                {(project.status === 'queued' || project.status === 'processing') && (
                  <div className="mt-3.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E3E1CC]">
                      <div
                        className="h-full rounded-full bg-[#4688BD] transition-all duration-300"
                        style={{ width: `${project.progress || 10}%` }}
                      />
                    </div>
                    <p className="mt-1 truncate text-[11px] text-[#5A6780]">
                      {project.progressMessage || 'Indexing...'}
                    </p>
                  </div>
                )}

                {project.status === 'failed' && project.error && (
                  <p className="mt-2 line-clamp-2 text-[11px] text-[#8E2A24]">{project.error}</p>
                )}
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-[#E9E7D7] pt-3.5 text-xs text-[#5A6780]">
                <div className="flex items-center gap-3.5">
                  <span className="inline-flex items-center gap-1 font-mono text-[11.5px]">
                    <Layers className="h-3.5 w-3.5 text-[#4688BD]" />
                    {project.stats?.chunkCount || 0}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11.5px]">
                    <FileText className="h-3.5 w-3.5 text-[#2E9FBA]" />
                    {project.stats?.docCount || 0}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#304B8E] transition group-hover:translate-x-0.5">
                  Open
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}
