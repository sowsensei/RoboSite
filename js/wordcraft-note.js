const viewer = document.querySelector(".wc-view");
const scene = viewer.querySelector(".wc-scene");
const focus = viewer.querySelector(".wc-detail");

function position(frame) {
  const img = frame.querySelector("img");
  if (!img.naturalWidth || !frame.clientWidth) return;
  const [x, y, w, h] = frame.dataset.box.split(",").map(Number);
  const width = frame.clientWidth;
  const height = frame.clientHeight;
  const overview = frame === scene;
  const scale = overview ? width / img.naturalWidth :
    Math.min(frame === focus ? 2 : 1.4, (width - 18) / w, (height - 16) / h);
  function offset(size, extent, center) {
    if (overview) return 0;
    if (size >= extent) return (size - extent) / 2;
    return Math.max(size - extent, Math.min(0, size / 2 - center * scale));
  }
  const left = offset(width, img.naturalWidth * scale, x + w / 2);
  const top = offset(height, img.naturalHeight * scale, y + h / 2);
  if (!overview) {
    img.style.width = img.naturalWidth * scale + "px";
    img.style.left = left + "px";
    img.style.top = top + "px";
  }
  const marker = frame.querySelector("i");
  Object.assign(marker.style, {
    left: left + x * scale + "px", top: top + y * scale + "px",
    width: w * scale + "px", height: h * scale + "px",
  });
  frame.classList.add("ready");
}

const observer = new ResizeObserver(entries => entries.forEach(({target}) => position(target)));
function watch(frame) {
  frame.querySelector("img").addEventListener("load", () => position(frame));
  observer.observe(frame);
}
watch(scene);
watch(focus);

for (const link of document.querySelectorAll(".wc-locate")) {
  const detail = link.querySelector(".wc-detail");
  detail.dataset.box = link.dataset.box;
  watch(detail);
  link.setAttribute("aria-haspopup", "dialog");
  link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const row = link.closest(".wc-action");
    viewer.querySelector("h2").textContent = row.querySelector("h4").textContent;
    viewer.querySelector("p").textContent = row.querySelector("p").textContent;
    for (const frame of [scene, focus]) {
      frame.classList.remove("ready");
      frame.dataset.box = link.dataset.box;
      frame.querySelector("img").src = link.href;
    }
    viewer.showModal();
    viewer.scrollTop = 0;
    position(scene);
    position(focus);
  });
}

viewer.addEventListener("click", event => {
  const box = viewer.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom) viewer.close();
});
