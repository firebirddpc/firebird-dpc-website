// Native controls remain available if JavaScript is disabled.
for (const player of document.querySelectorAll(".firebird-patient-video-player")) {
  const video = player.querySelector("video");
  const button = player.querySelector("button");
  if (!video || !button) continue;
  let keyboardStart = false;
  const revealControls = () => {
    video.controls = true;
    video.removeAttribute("tabindex");
    button.hidden = true;
    if (keyboardStart) video.focus({preventScroll:true});
    keyboardStart = false;
  };
  video.controls = false;
  video.tabIndex = -1;
  button.hidden = false;
  video.addEventListener("play", revealControls);
  button.addEventListener("click", () => {
    keyboardStart = document.activeElement === button;
    try {
      const result = video.play();
      if (result && typeof result.catch === "function") result.catch(revealControls);
    } catch { revealControls(); }
  });
}
