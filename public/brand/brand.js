// Copy buttons on /brand/. In its own file because the site's security rules block inline scripts.
for (const b of document.querySelectorAll(".copy")) {
  const label = b.textContent;
  b.addEventListener("click", async () => {
    const from = b.dataset.copyFrom;
    try {
      await navigator.clipboard.writeText(from ? document.getElementById(from).textContent : b.dataset.copy);
      b.textContent = "Copied";
    } catch {
      b.textContent = "Select and copy it by hand";
    }
    setTimeout(() => (b.textContent = label), 1500);
  });
}
