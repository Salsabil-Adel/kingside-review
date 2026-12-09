import { formatUnixDate } from '../domain/format';
import type { ChessComProfile } from '../services/chesscom/types';

export function ProfileCard({ profile, onDisconnect }: { profile: ChessComProfile; onDisconnect: () => void }) {
  const facts: Array<[string, string]> = [];
  if (profile.name) facts.push(['Name', profile.name]);
  if (profile.countryCode) facts.push(['Country', profile.countryCode]);
  if (profile.location) facts.push(['Location', profile.location]);
  if (profile.followers !== null) facts.push(['Followers', String(profile.followers)]);
  facts.push(['Joined', formatUnixDate(profile.joined)]);
  facts.push(['Last online', formatUnixDate(profile.lastOnline)]);
  if (profile.status) facts.push(['Status', profile.status]);

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4" data-testid="profile-card">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        {profile.avatar ? (
          <img src={profile.avatar} alt="" referrerPolicy="no-referrer" className="h-16 w-16 rounded-md bg-zinc-800 object-cover" />
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-md bg-zinc-800 text-2xl text-zinc-500" aria-hidden="true">
            ♞
          </div>
        )}
        <div className="min-w-[10rem] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {profile.title && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-xs font-semibold text-amber-300">{profile.title}</span>}
            <h2 className="truncate text-lg font-semibold text-zinc-50">{profile.username}</h2>
            {profile.verified && <span className="text-xs text-emerald-400">verified</span>}
            {profile.isStreamer && <span className="text-xs text-purple-300">streamer</span>}
          </div>
          {profile.url && (
            <a href={profile.url} target="_blank" rel="noopener noreferrer" className="text-sm text-emerald-400 hover:underline">
              View public profile on Chess.com ↗
            </a>
          )}
        </div>
        <button onClick={onDisconnect} className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800">
          Change username
        </button>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs uppercase tracking-wide text-zinc-500">{k}</dt>
            <dd className="truncate text-zinc-200">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
