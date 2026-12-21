import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, Plus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext.jsx';
import { BrandLogo } from './BrandLogo.jsx';

export function AppShell({ children, fullHeight = false }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const handleLogout = async () => {
    await logout();
    queryClient.clear();
    navigate('/login');
  };

  return (
    <div
      className={`flex flex-col bg-[#F0EFE0] text-[#1A2744] ${
        fullHeight ? 'h-screen overflow-hidden' : 'min-h-screen'
      }`}
    >
      <header className="shrink-0 border-b border-[#D9D7C2] bg-[#FCFBF6]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-3 transition hover:opacity-90">
            <BrandLogo size={32} subtitle="Interview Coach" />
          </Link>

          <div className="flex items-center gap-3">
            <Link
              to="/projects/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#304B8E] px-3.5 py-2 text-xs font-semibold text-[#FCFBF6] shadow-card transition hover:bg-[#24396E]"
            >
              <Plus className="h-3.5 w-3.5" />
              New project
            </Link>
            <div className="hidden h-5 w-px bg-[#D9D7C2] sm:block" />
            <span className="hidden text-xs font-medium text-[#46536C] sm:inline">
              {user?.name}
            </span>
            <button
              onClick={handleLogout}
              title="Log out"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1CEB5] bg-white px-2.5 py-1.5 text-xs font-medium text-[#304B8E] transition hover:border-[#4688BD] hover:bg-[#EFF5FB]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </div>
      </header>

      <main
        className={
          fullHeight
            ? 'min-h-0 flex-1 overflow-hidden'
            : 'mx-auto w-full max-w-7xl flex-1 px-4 py-9 sm:px-6'
        }
      >
        {children}
      </main>
    </div>
  );
}
