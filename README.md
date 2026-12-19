# Graphogram

A live video circle for up to eight people and AI performers. Drag a seat, turn the room, or connect two voices. Choose **Across** to see the world through your seat while keeping the circle in view.

[Play solo with three agents](https://kggalvin.github.io/graphogram/?solo) · [Open the shared room](https://kggalvin.github.io/graphogram/) · [Host an invite-only room](https://kggalvin.github.io/graphogram/?private)

## Try a first scene

In solo mode, switch to Across and drag seat 3 toward seat 2. Watch the colors blend. Under Settings choose Multiple, connect both numbers, then use **Hear agents together**. For a game, open Help and try Blind Spot.

## Playing with people

[Enter Graphogram](https://kggalvin.github.io/graphogram/) on two devices to sit together automatically. The room is public. The first browser hosts it with three voiced agents. If the host leaves, the other browsers try to form a new room with their cameras and microphones off. Seats may change. A free agent can give up its place to admit another person when the room is full.

Tap **Hear 2** to connect. Turn on **Mic**, wait for **Listening**, ask “What can you tell me about the moon?” and pause. Or type into chat with the mic off. **Replay voice** repeats the last reply. Say “story” or “dare” to hear an authored Kokoro line. With mic and sound on, hum a steady note for a story or clue.

Each agent can improvise in English. These are fictional characters using a small model that can get things wrong. Disconnecting from an agent clears its conversation. Chat and speech processing for your agent stay in your browser. No account or API key is required.

- **Settings → Talk to agents in English** uses Vosk to transcribe your mic when you select an agent in chat and enable Send to that seat. It pauses when the agent speaks. The first use downloads about 47 MB.
- **Settings → Let agents improvise** loads SmolLM2-135M for the first open-ended question (about 94 MB), then an English voice for generated replies (18 MB with sound on). Disable it to keep just the scripted replies. Downloads can take a while, especially on mobile. The game falls back to scripted lines if the local chat model cannot load. Software and model credits are in `speech/NOTICE.txt`.

- **Settings → Audio connections** lets the host set the mode for the entire room. **One at a time** is the default. Tap a free number or face to connect. Tap another to switch, or tap the same one to disconnect.
- In **Multiple**, tap seats independently to create or remove direct connections. With eight seats, each player can have seven links. Connect to two friends and you can hear both. They can hear each other only if they connect directly. Returning to **One at a time** keeps the newest compatible pairs and closes extra lines.
- The **Connections** panel has a **Send** switch for sharing your mic and a **Hear** switch for local playback on each line. The top Mic and Sound buttons control all lines together. When a person joins while your mic is already on, Send starts off for that person. If your mic is off, check Send before turning it on. Use headphones to prevent acoustic spill.
- Choose a number in the **Chat** column to send text privately, play Blind Spot or speak with one agent. Switching the chat leaves human audio alone. Messages, drafts and agent memory stay with that connection until it closes. Each player's conversation with an agent runs locally. In solo mode, connect two agents and choose **Hear agents together** to test overlapping greetings and individual Hear controls.
- A curved line gets brighter as voices get louder. Everyone sees which seats are connected. Only the endpoints see the moving trace of their audio. On-device fallback voices don't expose an audio signal to the visualizer.
- In **Circle**, drag **YOU**. As host, try dragging 3 beside 2 or directly onto 2, then switch to **Across**. Drag a number to separate overlapping figures. Each camera or wireframe portrait extends out from the thin ring. Its field of view starts at the same point on the ring. Near and Far set the widths there and opposite you as percentages of the distance between those points. In **Across**, a short panorama spans the top of the room. The square Circle below stays interactive. Move your seat or drag the panorama to turn, and select a person in either view to connect. Each arrow moves you 15° for a full turn in 24 steps. Shift and an arrow move 5°. The degree marks stay fixed in the room. People can overlap or slide partly out of view.
- **Appearance → Avatar size** scales all wireframes and videos in both views on your screen. Each seat gets one equal share of the wall in Across. Six seats give each band 60°. Moving closer mixes colors along the overlap and leaves white space elsewhere. Turn on **Show grid in Across** to see the curved wall.
- **Blend mode** applies in both views. **Balanced** combines light and pigment and varies the center with the positions and view widths. **Additive** gives a white center at the default light level. **Subtractive** mixes yellow and blue to green. **Multiply** darkens overlapping layers. Move **Overlap light** to tune the shared areas. **Agent tint** shows the assigned seat color under translucent white wireframes. Try **Opposite** for a complementary hue or **White** for plain wireframes. Only agents change. Your browser remembers these choices. **Reset** next to Appearance restores the defaults without moving any seats.
- **Hide panel** and **Show panel** toggle the controls and chat. **Add agent** fills one empty chair at a time up to eight occupants including you. **×** beside an agent frees the seat. **Re-space** restores even spacing. Hosts can match agents’ view widths to their own.
- **Help → Play Blind Spot** starts an optional hunt for eight symbols. Tell your partner what you see behind their chair. Their clue helps you identify the symbol behind yours. If a wall is hidden, move opposite one another or widen both views.

**Invite** copies a link to the current room. For a separate table, choose **Invite → Start invite-only room**. Share that new link privately and keep the host tab open. Choose [Open solo](https://kggalvin.github.io/graphogram/?solo) to play with the agents on your device.

Mic, camera and speaker controls sit at the top. Camera and mic start off. A live mic can follow your deliberate tap on an available person. Your mic switches off when the last connection ends. Everyone in the room can see an enabled camera. Cameras appear in color. Choose **Settings → Black-and-white cameras** to change your local view. The browser uses [MediaPipe Selfie Segmentation](https://github.com/google-ai-edge/mediapipe) or a fixed cutout, and some background may show through.

The eight still wireframe portraits use [MakeHuman’s CC0 mesh data](https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md), with geometry credits in `people.js`. Bundled software and font notices are in `vision/`, `peer-licenses.txt` and `fonts/`.

## Running the project

The repository root is a standalone static site. GitHub Pages publishes the root of `main` after each push. Keep the trailing slash in subdirectory deployments and keep the bundled models, media and license notices together. Serve the app over HTTPS or localhost. Run the geometry and room checks with `node --test tests/*.test.mjs` on Node 22 or later.

The room host is a browser tab. PeerJS supplies signaling and a STUN server assists direct WebRTC connections. This test build has no TURN relay, so some networks cannot connect. Anyone with the invite code can try to join. Avoid sharing sensitive material in the public room.

Authored responses use prerecorded [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) voices. See [speech credits](speech/NOTICE.txt) and [voice credits](speech/voice/NOTICE.txt) for the on-device components.
