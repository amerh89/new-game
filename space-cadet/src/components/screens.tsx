'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MISSIONS, RANKS } from '@/game/missions';
import {
  ACHIEVEMENTS, BALL_SKINS, THEMES, dailyChallenge,
  type CameraMode, type Mode, type Profile, type Quality,
} from '@/game/profile';
import type { GameOverInfo, ScreenId } from '@/game/runtime';
import type { GameRuntime } from '@/game/runtime';
import { TEXT } from '@/table/layout';
import { TABLES, TABLE_IDS } from '@/table/tables';

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

const QUALITIES: Quality[] = ['low', 'medium', 'high', 'ultra'];
const CAMERAS: CameraMode[] = ['classic', 'modern'];
const LB_MODES: (Mode | 'all')[] = ['all', 'classic', 'campaign', 'endless', 'daily'];

export function Screens({
  screen,
  profile,
  gameOver,
  runtime,
}: {
  screen: ScreenId | null;
  profile: Profile;
  gameOver: GameOverInfo | null;
  runtime: GameRuntime;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [lbFilter, setLbFilter] = useState<Mode | 'all'>('all');

  useEffect(() => {
    if (!screen) return;
    const first = rootRef.current?.querySelector<HTMLElement>('[data-autofocus], .btn.primary');
    if (first && matchMedia('(pointer: fine)').matches) first.focus({ preventScroll: true });
  }, [screen]);

  const go = (next: ScreenId | null) => () => {
    runtime.blip();
    runtime.showScreen(next);
  };

  const act = (fn: () => void) => () => {
    runtime.blip();
    fn();
  };

  let body: ReactNode = null;
  if (screen === 'title') body = <Title profile={profile} go={go} runtime={runtime} />;
  else if (screen === 'modes') body = <Modes profile={profile} go={go} start={(m) => act(() => runtime.startGame(m))} />;
  else if (screen === 'settings' || screen === 'settings-pause') {
    body = <Settings profile={profile} inPause={screen === 'settings-pause'} go={go} runtime={runtime} />;
  } else if (screen === 'hangar') body = <Hangar profile={profile} go={go} runtime={runtime} />;
  else if (screen === 'achievements') body = <Medals profile={profile} go={go} />;
  else if (screen === 'stats') body = <Stats profile={profile} go={go} />;
  else if (screen === 'leaderboard') {
    body = <Leaderboard profile={profile} filter={lbFilter} setFilter={(m) => { runtime.blip(); setLbFilter(m); }} go={go} />;
  } else if (screen === 'howto' || screen === 'howto-pause') body = <Howto inPause={screen === 'howto-pause'} go={go} />;
  else if (screen === 'pause') {
    body = (
      <div className="screen">
        <div className="card panel-glass center">
          <h2>PAUSED</h2>
          <div className="menu">
            <button type="button" className="btn primary" onClick={act(runtime.resume)}>RESUME</button>
            <button type="button" className="btn" onClick={act(runtime.restart)}>RESTART</button>
            <button type="button" className="btn" onClick={go('settings-pause')}>SETTINGS</button>
            <button type="button" className="btn" onClick={go('howto-pause')}>HOW TO PLAY</button>
            <button type="button" className="btn" onClick={act(runtime.quit)}>QUIT TO MENU</button>
          </div>
        </div>
      </div>
    );
  } else if (screen === 'confirm-reset') {
    body = (
      <div className="screen">
        <div className="card panel-glass center">
          <h2>RESET PROGRESS?</h2>
          <p className="muted">This erases your ranks, unlocks, achievements, statistics and leaderboard on this device.</p>
          <div className="foot">
            <button type="button" className="btn" onClick={go('settings')}>CANCEL</button>
            <button type="button" className="btn primary" onClick={act(runtime.resetProgress)}>ERASE</button>
          </div>
        </div>
      </div>
    );
  } else if (screen === 'gameover' && gameOver) {
    body = (
      <GameOver
        initialName={profile.lastName}
        info={gameOver}
        onAgain={act(runtime.restart)}
        onMenu={act(runtime.quit)}
        onSubmit={(clean) => {
          runtime.blip();
          setLbFilter('all');
          runtime.submitName(clean);
        }}
      />
    );
  }

  return (
    <div id="screens" ref={rootRef}>
      {body}
    </div>
  );
}

function Title({ profile, go, runtime }: { profile: Profile; go: (s: ScreenId) => () => void; runtime: GameRuntime }) {
  const d = dailyChallenge();
  const done = profile.daily[d.date]?.completed;
  const best = Math.max(...Object.values(profile.stats.bestScore));
  return (
    <div className="screen clear">
      <div>
        <div className="title-block">
          <div className="title">{TEXT.title}</div>
          <div className="subtitle">{TEXT.subtitle}</div>
        </div>
        <div className="menu">
          <div className="table-pick" role="radiogroup" aria-label="Table">
            {TABLE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={profile.settings.table === id}
                className={`opt ${profile.settings.table === id ? 'on' : ''}`}
                onClick={() => runtime.setTable(id)}
              >
                {TABLES[id].text.title}
              </button>
            ))}
          </div>
          <div className="muted center table-blurb">{TEXT.blurb}</div>
          <button type="button" className="btn primary" onClick={go('modes')}>LAUNCH</button>
          <div className="grid2">
            <button type="button" className="btn" onClick={go('hangar')}>HANGAR</button>
            <button type="button" className="btn" onClick={go('achievements')}>MEDALS</button>
            <button type="button" className="btn" onClick={go('leaderboard')}>SCORES</button>
            <button type="button" className="btn" onClick={go('stats')}>STATS</button>
          </div>
          <div className="grid2">
            <button type="button" className="btn" onClick={go('settings')}>SETTINGS</button>
            <button type="button" className="btn" onClick={go('howto')}>HOW TO PLAY</button>
          </div>
          <div className="muted center" style={{ marginTop: 6 }}>
            RANK: {RANKS[profile.stats.highestRank].toUpperCase()} · BEST {fmt(best)}
            {done ? ' · DAILY ✓' : ''}
          </div>
        </div>
      </div>
    </div>
  );
}

function Modes({
  profile,
  go,
  start,
}: {
  profile: Profile;
  go: (s: ScreenId) => () => void;
  start: (m: Mode) => () => void;
}) {
  const d = dailyChallenge();
  const today = profile.daily[d.date];
  const c = profile.campaign;
  const next = MISSIONS[c.mission % MISSIONS.length];
  const nextName = next.secret && c.rank < 8 ? 'Classified' : next.name;
  return (
    <div className="screen">
      <div className="card panel-glass">
        <h2>SELECT MISSION PROFILE</h2>
        <div className="menu" style={{ width: '100%' }}>
          <button type="button" className="btn primary" onClick={start('classic')}>
            CLASSIC<span className="desc">The original rules: 3 balls, earn ranks from Cadet up in one game.</span>
          </button>
          <button type="button" className="btn" onClick={start('campaign')}>
            CAMPAIGN
            <span className="desc">
              Progress is saved. Current rank {RANKS[c.rank]} · next: {nextName}
              {c.loop ? ` · Elite loop ${c.loop}` : ''}
            </span>
          </button>
          <button type="button" className="btn" onClick={start('endless')}>
            ENDLESS<span className="desc">One ball, rising gravity. Missions recharge your shield. Survive.</span>
          </button>
          <div className="daily">
            <b>DAILY CHALLENGE · {d.date}</b>
            <br />
            {d.modifier.name}: {d.modifier.desc}
            <br />
            Goal: {d.goal.text}
            {today ? (
              <>
                <br />
                Best today: {fmt(today.best)} {today.completed ? <>· <b>COMPLETE ✓</b></> : ''}
              </>
            ) : null}
          </div>
          <button type="button" className="btn" onClick={start('daily')}>PLAY DAILY CHALLENGE</button>
        </div>
        <div className="foot">
          <button type="button" className="btn small" onClick={go('title')}>BACK</button>
        </div>
      </div>
    </div>
  );
}

function Opt({ on, children, onClick }: { on: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className={`opt ${on ? 'on' : ''}`} onClick={onClick}>
      {children}
    </button>
  );
}

function Settings({
  profile,
  inPause,
  go,
  runtime,
}: {
  profile: Profile;
  inPause: boolean;
  go: (s: ScreenId) => () => void;
  runtime: GameRuntime;
}) {
  const s = profile.settings;
  const pick = (key: 'quality' | 'camera' | 'voice' | 'slowmo' | 'haptics' | 'shake' | 'showFps', value: string | boolean) => () => {
    runtime.blip();
    runtime.setSetting(key, value as never);
  };
  return (
    <div className="screen">
      <div className="card panel-glass">
        <h2>SETTINGS</h2>
        <div className="setting">
          GRAPHICS
          <div className="opts">
            {QUALITIES.map((v) => (
              <Opt key={v} on={s.quality === v} onClick={pick('quality', v)}>{v.toUpperCase()}</Opt>
            ))}
          </div>
        </div>
        <div className="setting">
          CAMERA
          <div className="opts">
            {CAMERAS.map((v) => (
              <Opt key={v} on={s.camera === v} onClick={pick('camera', v)}>{v === 'classic' ? 'FLAT CLASSIC' : '3D PERSPECTIVE'}</Opt>
            ))}
          </div>
        </div>
        <div className="setting">
          MUSIC
          <input type="range" min={0} max={1} step={0.05} value={s.musicVol} aria-label="Music volume" onChange={(e) => runtime.setSetting('musicVol', parseFloat(e.target.value))} />
        </div>
        <div className="setting">
          SOUND FX
          <input type="range" min={0} max={1} step={0.05} value={s.sfxVol} aria-label="Sound effects volume" onChange={(e) => runtime.setSetting('sfxVol', parseFloat(e.target.value))} />
        </div>
        <div className="setting">
          VOICE VOLUME
          <input type="range" min={0} max={1} step={0.05} value={s.voiceVol} aria-label="Voice volume" onChange={(e) => runtime.setSetting('voiceVol', parseFloat(e.target.value))} />
        </div>
        <div className="setting">
          COMMANDER VOICE
          <div className="opts">
            <Opt on={s.voice} onClick={pick('voice', true)}>ON</Opt>
            <Opt on={!s.voice} onClick={pick('voice', false)}>OFF</Opt>
          </div>
        </div>
        <div className="setting">
          CINEMATIC SLOW-MO
          <div className="opts">
            <Opt on={s.slowmo} onClick={pick('slowmo', true)}>ON</Opt>
            <Opt on={!s.slowmo} onClick={pick('slowmo', false)}>OFF</Opt>
          </div>
        </div>
        <div className="setting">
          SCREEN SHAKE
          <div className="opts">
            <Opt on={s.shake} onClick={pick('shake', true)}>ON</Opt>
            <Opt on={!s.shake} onClick={pick('shake', false)}>OFF</Opt>
          </div>
        </div>
        <div className="setting">
          VIBRATION
          <div className="opts">
            <Opt on={s.haptics} onClick={pick('haptics', true)}>ON</Opt>
            <Opt on={!s.haptics} onClick={pick('haptics', false)}>OFF</Opt>
          </div>
        </div>
        <div className="setting">
          FPS COUNTER
          <div className="opts">
            <Opt on={s.showFps} onClick={pick('showFps', true)}>ON</Opt>
            <Opt on={!s.showFps} onClick={pick('showFps', false)}>OFF</Opt>
          </div>
        </div>
        <div className="foot">
          <button type="button" className="btn small" onClick={go(inPause ? 'pause' : 'title')}>BACK</button>
          {inPause ? null : (
            <button type="button" className="btn small" onClick={go('confirm-reset')}>RESET PROGRESS</button>
          )}
        </div>
      </div>
    </div>
  );
}

function Hangar({ profile, go, runtime }: { profile: Profile; go: (s: ScreenId) => () => void; runtime: GameRuntime }) {
  return (
    <div className="screen">
      <div className="card wide panel-glass">
        <h2>HANGAR</h2>
        <div className="split">
          <div>
            <div className="lbl" style={{ marginBottom: 8 }}>BALL SKINS</div>
            <div className="list">
              {BALL_SKINS.map((skin) => {
                const unlocked = profile.unlockedSkins.includes(skin.id);
                const selected = profile.settings.ballSkin === skin.id;
                return (
                  <div key={skin.id} className={`item ${unlocked ? '' : 'locked'} ${selected ? 'sel' : ''}`}>
                    <div className="ic" style={{ background: `radial-gradient(circle at 35% 30%, #fff, ${skin.color} 45%, ${skin.emissive ?? '#111'})`, boxShadow: `0 0 10px ${skin.emissive ?? skin.color}` }} />
                    <div>
                      <div className="tt">{skin.name}</div>
                      <div className="dd">{unlocked ? skin.desc : `🔒 ${skin.unlock}`}</div>
                    </div>
                    <div className="rt">
                      {unlocked ? (
                        <button type="button" className={`opt ${selected ? 'on' : ''}`} onClick={() => { runtime.blip(); runtime.setSetting('ballSkin', skin.id); }}>
                          {selected ? 'EQUIPPED' : 'EQUIP'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div>
            <div className="lbl" style={{ marginBottom: 8 }}>LIGHTING THEMES</div>
            <div className="list">
              {THEMES.map((theme) => {
                const unlocked = profile.unlockedThemes.includes(theme.id);
                const selected = profile.settings.theme === theme.id;
                return (
                  <div key={theme.id} className={`item ${unlocked ? '' : 'locked'} ${selected ? 'sel' : ''}`}>
                    <div className="ic" style={{ background: `conic-gradient(${theme.primary}, ${theme.secondary}, ${theme.accent}, ${theme.primary})` }} />
                    <div>
                      <div className="tt">{theme.name}</div>
                      <div className="dd">{unlocked ? 'Table lighting theme' : `🔒 ${theme.unlock}`}</div>
                    </div>
                    <div className="rt">
                      {unlocked ? (
                        <button type="button" className={`opt ${selected ? 'on' : ''}`} onClick={() => { runtime.blip(); runtime.setSetting('theme', theme.id); }}>
                          {selected ? 'ACTIVE' : 'APPLY'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div className="foot">
          <button type="button" className="btn small" onClick={go('title')}>BACK</button>
        </div>
      </div>
    </div>
  );
}

function Medals({ profile, go }: { profile: Profile; go: (s: ScreenId) => () => void }) {
  const got = ACHIEVEMENTS.filter((a) => profile.achievements[a.id]).length;
  return (
    <div className="screen">
      <div className="card wide panel-glass">
        <h2>MEDALS · {got}/{ACHIEVEMENTS.length}</h2>
        <div className="list">
          {ACHIEVEMENTS.map((a) => {
            const when = profile.achievements[a.id];
            return (
              <div key={a.id} className={`item ${when ? '' : 'locked'}`}>
                <div className="ic" style={{ background: when ? 'radial-gradient(circle,#fff3b0,#ffb300)' : 'rgba(255,255,255,0.08)' }}>{when ? '★' : '☆'}</div>
                <div>
                  <div className="tt">{a.name}</div>
                  <div className="dd">{a.desc}</div>
                </div>
                <div className="rt dd">{when ? new Date(when).toLocaleDateString() : ''}</div>
              </div>
            );
          })}
        </div>
        <div className="foot">
          <button type="button" className="btn small" onClick={go('title')}>BACK</button>
        </div>
      </div>
    </div>
  );
}

function Stats({ profile, go }: { profile: Profile; go: (s: ScreenId) => () => void }) {
  const s = profile.stats;
  const time = `${Math.floor(s.playTime / 3600)}h ${Math.floor((s.playTime % 3600) / 60)}m`;
  const rows: [string, string | number][] = [
    ['GAMES PLAYED', s.gamesPlayed], ['TOTAL SCORE', fmt(s.totalScore)], ['PLAY TIME', time],
    ['BEST CLASSIC', fmt(s.bestScore.classic)], ['BEST CAMPAIGN', fmt(s.bestScore.campaign)], ['BEST ENDLESS', fmt(s.bestScore.endless)],
    ['BEST DAILY', fmt(s.bestScore.daily)], ['HIGHEST RANK', RANKS[s.highestRank]], ['MISSIONS DONE', s.missionsCompleted],
    ['MISSIONS FAILED', s.missionsFailed], ['RAMP SHOTS', s.rampShots], ['ORBITS', s.orbitShots], ['BUMPER HITS', fmt(s.bumperHits)],
    ['SLINGSHOTS', fmt(s.slingHits)], ['SPINNER SPINS', fmt(s.spinnerSpins)], ['DROP TARGETS', s.dropTargets], ['ASTEROID FIELDS', s.dropBanks],
    ['BLACK HOLES', s.blackHoles], ['MULTIBALLS', s.multiballs], ['JACKPOTS', s.jackpots], ['SUPER JACKPOTS', s.superJackpots],
    ['SKILL SHOTS', s.skillShots], ['EXTRA BALLS', s.extraBalls], ['BALL SAVES', s.ballSaves], ['BEST COMBO', s.bestCombo],
    ['LONGEST BALL', `${Math.round(s.longestBall)}s`], ['NUDGES', s.nudges], ['TILTS', s.tilts], ['BALLS PLAYED', s.ballsPlayed],
    ['DAILY CHALLENGES', s.dailyCompleted],
  ];
  return (
    <div className="screen">
      <div className="card wide panel-glass">
        <h2>PILOT RECORD</h2>
        <div className="stats">
          {rows.map(([k, v]) => (
            <div className="stat" key={k}>
              <div className="v">{v}</div>
              <div className="k">{k}</div>
            </div>
          ))}
        </div>
        <div className="foot">
          <button type="button" className="btn small" onClick={go('title')}>BACK</button>
        </div>
      </div>
    </div>
  );
}

function Leaderboard({
  profile,
  filter,
  setFilter,
  go,
}: {
  profile: Profile;
  filter: Mode | 'all';
  setFilter: (m: Mode | 'all') => void;
  go: (s: ScreenId) => () => void;
}) {
  const list = profile.leaderboard.filter((e) => filter === 'all' || e.mode === filter).slice(0, 10);
  return (
    <div className="screen">
      <div className="card wide panel-glass">
        <h2>HALL OF FAME</h2>
        <div className="tabs">
          {LB_MODES.map((m) => (
            <button key={m} type="button" className={`opt ${filter === m ? 'on' : ''}`} onClick={() => setFilter(m)}>{m.toUpperCase()}</button>
          ))}
        </div>
        <table className="lb">
          <tbody>
            <tr><th>#</th><th>PILOT</th><th>MODE</th><th>RANK</th><th style={{ textAlign: 'right' }}>SCORE</th></tr>
            {list.length === 0 ? (
              <tr><td colSpan={5} className="muted center">No scores yet. Go make history, cadet.</td></tr>
            ) : list.map((e, i) => (
              <tr key={`${e.date}-${i}`}>
                <td>{i + 1}</td>
                <td>{e.name}</td>
                <td>{e.mode.toUpperCase()}</td>
                <td>{RANKS[e.rank] ?? ''}</td>
                <td className="s">{fmt(e.score)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="foot">
          <button type="button" className="btn small" onClick={go('title')}>BACK</button>
        </div>
      </div>
    </div>
  );
}

function Howto({ inPause, go }: { inPause: boolean; go: (s: ScreenId) => () => void }) {
  return (
    <div className="screen">
      <div className="card wide panel-glass how">
        <h2>FLIGHT MANUAL</h2>
        <div className="split">
          <div>
            <h4>KEYBOARD</h4>
            <div className="keys">
              <kbd>Z</kbd><span>or <kbd>←</kbd> / <kbd>Left Shift</kbd> — left flipper</span>
              <kbd>/</kbd><span>or <kbd>→</kbd> / <kbd>Right Shift</kbd> — right flipper</span>
              <kbd>Space</kbd><span>hold to pull the plunger, release to launch</span>
              <kbd>A</kbd> <span><kbd>D</kbd> — nudge the table (careful: tilt!)</span>
              <kbd>Esc</kbd><span>pause</span>
            </div>
            <h4>TOUCH</h4>
            <p>Hold the <b>left half</b> or <b>right half</b> of the screen for the flippers — use both at once. Drag the glowing <b>launcher</b> down and release to fire. Flick a finger upward to nudge.</p>
          </div>
          <div>
            <h4>MISSIONS & RANKS</h4>
            <p>Shoot the <b>{TEXT.hole.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase())}</b> when it glows to accept a mission. Complete its objectives before the timer runs out to earn a <b>promotion</b>.</p>
            <div className="ranklist">{RANKS.map((r) => <span key={r}>{r}</span>)}</div>
            <h4>SCORING</h4>
            <p>Roll through all three <b>NAV lanes</b> to raise the multiplier (flippers rotate lit lanes). The flashing ramp is the <b>lit ramp</b>: shoot it for growing points, then shoot the other ramp, which lights next. Every third lit ramp lights <b>both ramps</b> for 15 seconds. Make <b>both ramps</b> to light <b>lock</b>; lock two balls for <b>multiball</b> and jackpots; the super jackpot adds a ball. The <b>{TEXT.dropBank.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase())}</b> arms the <b>kickback</b>, and clearing it twice starts a 2-ball <b>{TEXT.frenzy.toLowerCase()}</b> with 5× bumpers. Plunge into the flashing lane for a <b>skill shot</b>.</p>
          </div>
        </div>
        <div className="foot">
          <button type="button" className="btn small" onClick={go(inPause ? 'pause' : 'title')}>BACK</button>
        </div>
      </div>
    </div>
  );
}

function GameOver({
  info,
  initialName,
  onAgain,
  onMenu,
  onSubmit,
}: {
  info: GameOverInfo;
  initialName: string;
  onAgain: () => void;
  onMenu: () => void;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const s = info.summary;
  const clock = `${Math.floor(s.duration / 60)}:${String(Math.floor(s.duration % 60)).padStart(2, '0')}`;
  return (
    <div className="screen">
      <div className="card panel-glass center">
        <h2>{s.mode === 'endless' ? 'PATROL ENDED' : 'GAME OVER'}</h2>
        {info.best ? <div className="chip" style={{ display: 'inline-block', marginBottom: 6 }}>NEW PERSONAL BEST</div> : null}
        <div className="big-score">{fmt(s.score)}</div>
        <div className="muted">
          RANK {RANKS[s.rank].toUpperCase()} · {s.missions} MISSION{s.missions === 1 ? '' : 'S'} · {s.ramps} RAMPS · {clock}
        </div>
        {s.mode === 'daily' ? (
          <div className="daily" style={{ marginTop: 12 }}>
            {info.dailyMet ? <b>DAILY GOAL COMPLETE ✓</b> : <>Daily goal not reached: {dailyChallenge().goal.text}</>}
          </div>
        ) : null}
        {info.unlocks.length ? (
          <div className="muted" style={{ marginTop: 10, color: 'var(--gold)' }}>
            {info.unlocks.map((line) => <div key={line}>{line}</div>)}
          </div>
        ) : null}
        {info.qualifies ? (
          <div style={{ marginTop: 16 }}>
            <div className="lbl" style={{ marginBottom: 6 }}>ENTER CALLSIGN FOR THE HALL OF FAME</div>
            <input
              className="name-input"
              maxLength={10}
              value={name}
              data-autofocus
              autoComplete="off"
              spellCheck={false}
              aria-label="Callsign"
              onChange={(e) => setName(e.target.value.toUpperCase())}
            />
            <div className="foot">
              <button
                type="button"
                className="btn primary"
                onClick={() => onSubmit((name || 'CADET').toUpperCase().replace(/[^A-Z0-9 _-]/g, '').slice(0, 10) || 'CADET')}
              >
                SAVE SCORE
              </button>
            </div>
          </div>
        ) : (
          <div className="foot">
            <button type="button" className="btn primary" onClick={onAgain}>PLAY AGAIN</button>
            <button type="button" className="btn" onClick={onMenu}>MAIN MENU</button>
          </div>
        )}
      </div>
    </div>
  );
}
