// A common set of stage controls. Each entry owns its programme and room.
const ratingId={jam:'patch',show:'bots',film:'film',shoulder:'eye',radio:'radio'}[document.documentElement.dataset.piece]
document.body.insertAdjacentHTML('afterbegin',`<div id="wrap">
<header>
 <a class="wordmark" href="../graphogram/games/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12H3l8-8m-8 8 8 8" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>gamebrain</a>
 <div class="actions"><span id="status" class="mono"></span><button type="button" data-rate="${ratingId}" title="Rate this game" aria-label="Rate this game" aria-haspopup="dialog"><span aria-hidden="true">☆</span> <span>Rate</span></button><button data-do="sound" id="sound" aria-label="Toggle show sound"></button><button data-do="rules" id="rules">How to play</button><button id="leave" data-do="leave" hidden>Leave</button></div>
</header>
<main id="front">
 <section class="showcase" aria-labelledby="showname">
  <h1 id="showname"><span></span></h1>
  <p class="genre"></p>
  <div class="start">
   <button class="btn primary" data-do="host">Host <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 17 17 3M4 3h13v13" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></button>
   <button class="btn bordered" data-do="join">Join by code</button>
   <button class="btn bordered" data-do="demo">Play solo <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2v16l13-8Z" fill="none" stroke="currentColor" stroke-width="1.7"/></svg></button>
  </div>
  <button id="playClip" hidden data-do="teaser"><svg viewBox="0 0 36 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M1 10h4l2-5 4 11 3-14 4 16 3-15 4 12 3-9 2 4h5"/></svg> Hear the agents</button>
  <audio id="teaser" src="./agents-humming.mp3" preload="none"></audio>
 </section>
 <footer><span>Mic &amp; camera optional</span></footer>
</main>
<main id="studio" hidden>
<div class="bar">
  <div><span class="mono" id="phase"></span><h2 id="caseTitle"></h2></div>
  <div class="invite"><button data-do="copy" id="code"></button><button class="btn primary" data-do="invite">Invite <b>+</b></button></div>
</div>
<div class="stage">
  <section class="floor">
    <div class="film"><div id="tiles"></div><div id="subtitle" hidden></div>
      <div class="voiceStrip"><button data-do="voices" id="voices" aria-pressed="true">Voices on</button>
       <div id="voiceCaptions" role="log" aria-label="Agent captions"></div>
      </div>
    </div>
    <div class="console">
      <div class="tools">
        <button data-do="mic" id="mic"></button>
        <button data-do="cam" id="cam"></button>
        <button id="grade" title="Switch camera color on this screen"></button>
        <button data-do="chat" id="chatB"></button>
        <button data-do="agent" id="agentB"></button>
        <button data-do="desk" id="deskB"></button>
      </div>
      <button hidden data-do="unlock" class="link" id="unlock">Hear the room →</button>
      <div id="network" hidden role="status"></div>
    <div id="support" role="status"></div>
    </div>
    <div class="files"><div id="casebook"></div></div>
  </section>
  <aside id="board">
    <div class="agents"><div class="agentFace"></div><div><div class="mono" id="deskName">Director</div><strong id="speaker"></strong></div><span id="tick" class="mono"></span></div>
    <div id="director" aria-live="polite"></div>
    <p id="advice" hidden></p>
  </aside>
</div>
<div id="lower"></div><div id="stageFoot"></div>
</main>
</div>
<dialog id="sheet"><div class="bar"><h3 id="label"></h3><button id="x" aria-label="Close dialog" data-do="close">×</button></div><div id="inside"></div></dialog>
<div id="toast" role="status" hidden></div>
<noscript>Turn on JavaScript to join the show.</noscript>
`)
document.querySelector('#showname span').textContent=document.title.split(' · ')[0]
document.querySelector('.genre').textContent=document.body.dataset.tagline
