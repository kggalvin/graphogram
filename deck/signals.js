// These labels are the v1 survey choices. Reuse the same label for the same action across games.
const entry = (title, ...mechanics) => ({title, mechanics})
export const games = {
  graph: entry('Graphogram', 'Link two voices', 'Move around a circle', 'Talk to an AI'),
  hmm: entry('Sherlock Hmmms', 'Compare clues', 'Spot a lie', 'Vote on a suspect'),
  brew: entry('Witches Brew', 'Stir to make music', 'Change a voice', 'Randomize a spell'),
  green: entry('Green Screen', 'Choose a set', 'Dress for a role', 'Pass a prop', 'Arrange the cast'),
  shape: entry('Shape Tag', 'Match a pose', 'Set a challenge', 'Move to the beat'),
  film: entry('Cold Read', 'Act out a scene', 'Follow timed cues', 'Dress for a role'),
  strings: entry('Sticky Fingers', 'Link fingertips', 'Play music with hands', 'Mirror a partner'),
  assemblage: entry('outta body', 'Build a shared face', 'Trade roles', 'Improvise a scene'),
  doll: entry('Marionettes', 'Pull puppet strings', 'Switch puppets', 'Mirror a partner'),
  trail: entry('Ant Farm', 'Pass secret notes', 'Hear nearby players', 'Turn around'),
  eye: entry('Over Your Shoulder', 'Mime a gift', 'Spot a lie', 'Team up with an AI'),
  patch: entry('Borrowed Voices', 'Change a voice', 'Trade controls', 'Layer effects'),
  radio: entry('Pirate Choir', 'Conduct a choir', 'Echo a tune', 'Steal the baton'),
  bots: entry('Just Between Us Chatbots', 'Improvise a scene', 'Trade roles', 'Vote on the ending'),
  improv: entry('Improv Studio', 'Share prompts', 'Take on a team challenge', 'Team up with an AI'),
  mafia: entry('Mafia', 'Form alliances', 'Act in secret at night', 'Vote on a suspect'),
  semantic: entry('Semantic Systems', 'Color the stage', 'Shape the soundscape', 'Tag a scene'),
  charades: entry('Charades', 'Act without words', 'Guess a prompt', 'Write a prompt'),
  trivia: entry('Dunno', 'Beat the clock', 'Answer questions', 'Hear the host'),
  specimen: entry('Exquisite Assembly', 'Build a shared face', 'Capture expressions', 'Direct a face'),
  twins: entry('Countermouth', 'Pass a note by mouth', 'Coordinate opposites'),
  shutter: entry('Blink Heist', 'Steal during a blink', 'Trade roles'),
  past: entry('The Third Yesterday', 'Hide marks', 'Recall a sequence', 'Set a challenge'),
  knots: entry('Borrowed Limbs', 'Match a pose', 'Reach a target', 'Pass the pose'),
  worm: entry('Through the Fold', 'Catch a delayed object', 'Reach a target', 'Trade roles'),
  slit: entry('Two Slits', 'Choose in secret', 'Coordinate opposites', 'Mirror a partner'),
  echo: entry('Missing Beat', 'Find a missing beat', 'Move to the beat'),
  forgery: entry('The Forgery', 'Memorize portraits', 'Spot a change'),
  spirit: entry('Automatic Writing', 'Share a pen', 'Trace a path', 'Trade controls'),
  carbon: entry('Double Exposure', 'Layer portraits', 'Reach a target', 'Hold a pose together'),
  class: entry('The Understudy', 'Improvise a scene', 'Team up with an AI', 'Trade roles')
}

const variations = {
  'Unclear rules': 'Show one move and let players try it before the first round.',
  'Awkward controls': 'Give the main action a single tap alternative.',
  'Joining the room': 'Preview the first turn while the room connects.',
  'Audio or video': 'Let players check their own picture and sound before starting.',
  'Too slow': 'Cut the wait between turns in half.',
  'Too fast': 'Let players start the next turn when ready.',
  'Repetition': 'Vary one rule each round and keep the controls unchanged.',
  'Little interaction': 'Let one player’s action change the next player’s options.'
}
export const snags = Object.keys(variations)
export const wishes = [
  'More teamwork', 'More rivalry', 'More chaos', 'More strategy', 'More music',
  'More movement', 'More storytelling', 'More AI characters'
]

// Parse the same way for local saves, peer submissions and file imports.
// Only the returned fields can be stored. Player text stays out of summaries.
export function clean(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const {v, id, game, build, updated, stars, replay = '', group = '',
    keep = [], snag = [], wish = [], note = ''} = raw
  if (v !== 1 || typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id) ||
      typeof game !== 'string' || !Object.hasOwn(games, game) ||
      typeof build !== 'string' || !/^\d{1,4}(?:\.\d{1,4}){0,4}$/.test(build) ||
      typeof updated !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(updated) ||
      !Number.isFinite(Date.parse(updated)) || new Date(updated).toISOString() !== updated ||
      !Number.isInteger(stars) || stars < 1 || stars > 5 ||
      !['', 'yes', 'maybe', 'no'].includes(replay) || !['', 'solo', 'pair', 'group'].includes(group) ||
      typeof note !== 'string' || note.length > 800 || [...note].length > 400) return null
  for (const [picks, options] of [[keep, games[game].mechanics], [snag, snags], [wish, wishes]]) {
    if (!Array.isArray(picks) || picks.length > options.length ||
        new Set(picks).size !== picks.length || ![...picks].every(s => options.includes(s) || (game === 'trail' && picks === keep && s === 'Compare clues'))) return null
  }
  return {v, id, game, build, updated, stars, replay, group,
    keep: [...keep], snag: [...snag], wish: [...wish], note: note.trim()}
}

function stats(rows) {
  const replay = answer => rows.filter(r => r.replay === answer).length
  const replayYes = replay('yes'), replayMaybe = replay('maybe'), replayNo = replay('no')
  const average = rows.reduce((sum, r) => sum + r.stars, 0) / rows.length
  return {count: rows.length, average: Number(average.toFixed(2)),
    replayCount: replayYes + replayMaybe + replayNo, replayYes, replayMaybe, replayNo}
}

function split(rows, key, describe) {
  const bins = new Map()
  for (const row of rows) {
    if (!row[key]) continue
    if (!bins.has(row[key])) bins.set(row[key], [])
    bins.get(row[key]).push(row)
  }
  return Array.from(bins, ([name, values]) => ({[key]: name, ...describe(values)}))
}

function rank(rows, field) {
  const counts = new Map(), eligible = new Map()
  let answered = 0
  for (const row of rows) {
    if (!row[field].length) continue
    answered++
    for (const pick of row[field]) counts.set(pick, 1 + (counts.get(pick) || 0))
    // Other games may never have offered this choice.
    if (field === 'keep') for (const label of games[row.game].mechanics) {
      eligible.set(label, 1 + (eligible.get(label) || 0))
    }
  }
  return Array.from(counts, ([label, count]) => ({label, count, answered: eligible.get(label) || answered}))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'en'))
}

function describe(rows) {
  return {...stats(rows), keep: rank(rows, 'keep'), snag: rank(rows, 'snag'), wish: rank(rows, 'wish')}
}

const evidence = pick => '“' + pick.label + '” (' + pick.count + '/' + pick.answered + ')'

function nextTests(reports) {
  // Select one common difficulty per game. Prioritize raw reports over percentages from tiny samples.
  return reports.filter(g => g.snag.length)
    .sort((a, b) => b.snag[0].count - a.snag[0].count)
    .slice(0, 3).map(g => `${g.title} · ${evidence(g.snag[0])}. ${variations[g.snag[0].label]}`)
}

function remix(reports) {
  const picks = reports.flatMap(g => g.keep.map(pick => ({...pick, title: g.title})))
  let best = 0, proposal = ''
  for (const a of picks) for (const b of picks) {
    if (a.title === b.title || a.label === b.label || a.count + b.count <= best) continue
    best = a.count + b.count
    proposal = `Try one round where ${evidence(a)} from ${a.title} triggers ${evidence(b)} from ${b.title}.`
  }
  return proposal
}

export function summarize(records) {
  // A re-sent response and an edited response both keep their original random ID.
  const latest = new Map()
  for (const record of records) {
    const row = clean(record)
    if (row && (!latest.has(row.id) || row.updated > latest.get(row.id).updated)) latest.set(row.id, row)
  }
  const rows = [...latest.values()]
  const reports = split(rows, 'game', part => ({
    title: games[part[0].game].title, ...describe(part), groups: split(part, 'group', stats),
    builds: split(part, 'build', describe).sort((a, b) => a.build.localeCompare(b.build, 'en', {numeric: true}))
  })).sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, 'en'))
  return {responses: rows.length, games: reports, groups: split(rows, 'group', stats),
    keep: rank(rows, 'keep'), snag: rank(rows, 'snag'), wish: rank(rows, 'wish'),
    tests: nextTests(reports), remix: remix(reports)}
}

function score(g) {
  return `${g.average}/5 (n=${g.count})` +
    (g.replayCount ? `, ${g.replayYes}/${g.replayCount} would play again` : '')
}

// Only use an aggregate produced by summarize(). No notes or version strings enter the prompt.
export function brief(summary) {
  if (!summary.responses) return 'No ratings yet. Collect playtest feedback before proposing changes.'
  const lines = [
    'Playtest observations',
    `${summary.responses} ${summary.responses === 1 ? 'rating' : 'ratings'}. Treat small samples as tentative. Option counts use only answers to that question. Some questions allowed multiple choices.`
  ]
  for (const g of summary.groups) lines.push(`- ${g.group} · ${score(g)}`)
  for (const g of summary.games) {
    lines.push('', `${g.title} · ${score(g)}`)
    for (const [field, heading] of [['keep','Keep'], ['snag','Friction'], ['wish','Requests']]) {
      if (g[field].length) lines.push(`- ${heading} · ${g[field].slice(0, 2).map(evidence).join(', ')}`)
    }
    if (g.builds.length >= 2) {
      const [previous, latest] = g.builds.slice(-2)
      lines.push(`- Previous build ${score(previous)}. Latest build ${score(latest)}. Groups may differ.`)
    }
  }
  lines.push('', 'Proposed experiments', ...summary.tests.map(test => '- ' + test))
  if (summary.remix) lines.push(summary.remix)
  if (summary.wish.length) lines.push('Consider requests across games · ' + summary.wish.slice(0, 3).map(evidence).join(', '))
  lines.push('Design one playable round. Explain the first move, how players affect one another and how the round ends. ' +
    'Compare one change at a time with the original. Compare replay intent and ask which actions to keep or change.')
  return lines.join('\n')
}
