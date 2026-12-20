import { useEffect, useState } from 'react';
import { Gamepad2, MessageCircle } from 'lucide-react';
import api from '../../api';
import { getPresence, usePresenceVersion } from '../../api/presence';
import { openChatWindow } from '../../utils/openChat';
import { useBp } from './context';
import { Empty, Spinner } from './ui';

type Friend = { id: number; friend_details: { id: number; username: string; profile?: { display_name?: string; avatar_url?: string } } };

export default function FriendsScreen() {
  const bp = useBp();
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [error, setError] = useState(false);
  // перерисовка, когда друг заходит в сеть или запускает игру (WS presence)
  usePresenceVersion();

  useEffect(() => {
    let alive = true;
    api.get('/friends/list')
      .then((r) => alive && setFriends(Array.isArray(r.data) ? r.data : []))
      .catch(() => { if (alive) { setFriends([]); setError(true); } });
    return () => { alive = false; };
  }, []);

  if (friends === null) return <Spinner label="Загружаем друзей…" />;
  if (friends.length === 0) return <Empty>{error ? 'Не удалось загрузить друзей' : 'Список друзей пуст'}</Empty>;

  const rank = (f: Friend) => {
    const p = getPresence(f.friend_details.id);
    return p?.playing ? 0 : p?.online ? 1 : 2;
  };
  const name = (f: Friend) => f.friend_details.profile?.display_name || f.friend_details.username;
  const rows = [...friends].sort((a, b) => rank(a) - rank(b) || name(a).localeCompare(name(b), 'ru'));
  const online = rows.filter((f) => rank(f) < 2).length;

  return (
    <div className="bp-screen">
      <div className="bp-toolbar"><span className="bp-count">В сети: {online} из {rows.length}</span></div>
      <div className="bp-friends">
        {rows.map((f, i) => {
          const p = getPresence(f.friend_details.id);
          const avatar = f.friend_details.profile?.avatar_url;
          const status = p?.playing ? `Играет в ${p.playing}` : p?.online ? (p.away ? 'Нет на месте' : 'В сети') : 'Не в сети';
          return (
            <div key={f.id} className={`bp-friend ${p?.playing ? 'playing' : p?.online ? 'online' : 'offline'}`}>
              <div className="bp-avatar">
                {avatar ? <img src={avatar} alt="" draggable={false} /> : <span>{name(f).slice(0, 1).toUpperCase()}</span>}
                <i />
              </div>
              <div className="grow min-w-0">
                <div className="bp-friend-name">{name(f)}</div>
                <div className="bp-friend-status">{status}</div>
              </div>
              {p?.playing && p.playingId ? (
                <button type="button" className="bp-btn ghost" onClick={() => bp.openGame(Number(p.playingId))}>
                  <Gamepad2 /> Игра
                </button>
              ) : null}
              <button type="button" className="bp-btn" data-bp-autofocus={i === 0 || undefined} onClick={() => openChatWindow(f.friend_details.id)}>
                <MessageCircle /> Написать
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
