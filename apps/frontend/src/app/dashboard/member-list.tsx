"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { FormMessage } from "@/components/app/form";
import { BUTTON_SMALL } from "@/components/app/ui";

type Member = { userId: string; name: string; role: string };

const ROLE_LABEL: Record<string, string> = {
  owner: "Pemilik",
  member: "Anggota",
};

/**
 * US-07: every member sees who is in the workspace; only the owner gets the remove
 * action, and the handler enforces the same rule regardless (AGENTS §9). Kick deletes
 * exactly the target's membership row and does not rotate the invite code — the confirm
 * copy says so, so nobody expects a removed member to be locked out for good.
 */
export function MemberList({
  workspaceId,
  members,
  isOwner,
}: {
  workspaceId: string;
  members: Member[];
  isOwner: boolean;
}) {
  const router = useRouter();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function kick(member: Member) {
    if (pendingId) return;
    if (!window.confirm(`Keluarkan ${member.name} dari workspace?`)) return;

    setPendingId(member.userId);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(`/api/workspaces/${workspaceId}/members/${member.userId}`, {
        method: "DELETE",
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;

      if (!response.ok) {
        setError(
          typeof body?.message === "string"
            ? body.message
            : "Gagal mengeluarkan anggota. Coba lagi.",
        );
        return;
      }

      // The removed row unmounts the focused button: move focus to the section heading
      // and announce the change, or a keyboard/SR user is dropped back to <body>.
      setNotice("Anggota dikeluarkan.");
      headingRef.current?.focus();
      router.refresh();
    } catch {
      setError("Tidak bisa menghubungi server. Periksa koneksi lalu coba lagi.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section aria-labelledby="anggota-judul" className="mt-6 border-t border-rule pt-5">
      <h3
        id="anggota-judul"
        ref={headingRef}
        tabIndex={-1}
        className="text-small font-bold text-ink"
      >
        Anggota
      </h3>
      <p className="mt-1 text-small text-ink-muted">
        {isOwner
          ? "Dua orang, satu workspace. Anggota yang dikeluarkan kehilangan akses, tetapi bisa bergabung lagi dengan kode undangan yang sama."
          : "Dua orang, satu workspace. Hanya pemilik yang bisa mengeluarkan anggota."}
      </p>

      <div aria-live="polite">
        {notice ? (
          <p className="mt-3 rounded-sm border border-emerald/20 bg-emerald-soft px-4 py-3 text-small font-semibold text-emerald">
            {notice}
          </p>
        ) : null}
      </div>

      <FormMessage message={error} />

      {members.length === 0 ? (
        <p className="mt-3 text-small text-ink-muted">Belum ada anggota.</p>
      ) : (
        <ul className="mt-3 divide-y divide-rule">
          {members.map((member) => (
            <li key={member.userId} className="flex items-center justify-between gap-3 py-3">
              <span className="min-w-0">
                <span className="block truncate text-small font-semibold text-ink">
                  {member.name}
                </span>
                <span className="block text-small text-ink-muted">
                  {ROLE_LABEL[member.role] ?? "Anggota"}
                </span>
              </span>
              {isOwner && member.role !== "owner" ? (
                <button
                  type="button"
                  onClick={() => void kick(member)}
                  disabled={pendingId !== null}
                  aria-label={`Keluarkan ${member.name}`}
                  className={`${BUTTON_SMALL} shrink-0`}
                >
                  {pendingId === member.userId ? "Mengeluarkan…" : "Keluarkan"}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
