# Shape Tag

[Play](https://kggalvin.github.io/graphogram/shape-tag/). Start solo or host a room for up to eight players. Share the invite link or the three letters while the host tab stays open. Invitees join in warm-up. Rooms use their own PeerJS namespace.

* **Shape Snap** gives everyone the same shape on each of eight rounds at 100 BPM. Solo shows one camera and a personal score.
* **Tag** rotates the leader. Their captured outline becomes the target for everyone else. A missed pose skips the challenge. In solo play, a stand-in takes the other role.
* **Rush** draws a moving panel with a cutout. Match the dashed guide by the fourth beat. The freeze shows spill in red. Reduced motion keeps the opening at its final size.

The four timing marks fill on 3, 2, 1 and Snap. In Body mode, select Color or B&W by the camera controls to change all the video on your own screen. The setting stays in this browser and leaves the score unchanged.

Camera and microphone start off. Changing from Body to Hands only or back requires another local camera press. Body mode uses the shared portrait feed. When masking fails, a fixed crop can show background and cannot score. Hands only runs the bundled MediaPipe model in a local worker and sends a drawn silhouette. The host tab accepts scores on trust. Tag also shares a temporary 64-by-64 one-bit mask. Match quality is the area in common divided by the combined area.

Run the tests with npm test from the repository root. Serve the repository from localhost or HTTPS so relative assets, the worker and WebRTC are available.
