import React, { useState, useEffect } from 'react';
import Dashboard from './Dashboard';
import './index.css';

function App() {
  return (
    <div className="min-h-screen bg-background p-4 md:p-8 flex flex-col font-sans text-textMain selection:bg-primary/30">
      <header className="mb-6 flex justify-between items-center glass-panel px-6 py-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-primary/30 to-secondary/30 flex items-center justify-center border border-primary/40 shadow-[0_0_15px_rgba(59,130,246,0.3)]">
            <span className="text-primary font-black text-2xl tracking-tighter">MX</span>
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 uppercase">Motion Matrix</h1>
            <p className="text-xs text-textMuted uppercase tracking-widest mt-0.5">V2X Coordination Network</p>
          </div>
        </div>
        <div className="flex items-center gap-3 bg-black/40 px-4 py-2 rounded-full border border-white/5">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-success shadow-[0_0_10px_rgba(16,185,129,0.8)]"></span>
          </span>
          <span className="text-sm text-textMuted uppercase tracking-wider font-semibold">Live Feed Connected</span>
        </div>
      </header>
      
      <main className="flex-1 flex flex-col h-full overflow-hidden">
        <Dashboard />
      </main>
    </div>
  );
}

export default App;
