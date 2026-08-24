"use client";

import { useState } from "react";

export default function Home() {
  const [brandName, setBrandName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState([]);

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setResults([]);

    try {
      const res = await fetch("/api/generate-logo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "생성에 실패했어요.");
      setResults(data.results);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center bg-zinc-50 px-6 py-16 font-sans dark:bg-black">
      <main className="flex w-full max-w-2xl flex-col items-center gap-8">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          브랜드명만 입력하면 로고 시안 3개를 제안해드려요
        </h1>

        <form onSubmit={handleSubmit} className="flex w-full max-w-md gap-2">
          <input
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            placeholder="브랜드명을 입력하세요"
            className="flex-1 rounded-full border border-zinc-300 px-5 py-3 text-base outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={loading || !brandName.trim()}
            className="rounded-full bg-zinc-900 px-6 py-3 text-white disabled:opacity-40 dark:bg-white dark:text-black"
          >
            {loading ? "생성 중..." : "생성"}
          </button>
        </form>

        {error && <p className="text-sm text-red-500">{error}</p>}

        {results.length > 0 && (
          <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-3">
            {results.map((r) => (
              <div
                key={r.id}
                className="flex flex-col items-center gap-2 rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800"
              >
                <img src={r.image} alt={r.label} className="w-full rounded-lg" />
                <span className="text-sm text-zinc-500">{r.label}</span>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
