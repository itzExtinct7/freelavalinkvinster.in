(() => {
  const form = document.getElementById("feedbackForm");
  if (!form) return;
  const button = document.getElementById("feedbackSubmit");
  const status = document.getElementById("feedbackStatus");

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form).entries());
    button.disabled = true;
    button.textContent = "Sending…";
    status.className = "feedback-status";
    status.textContent = "Sending your feedback securely…";

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Your feedback could not be sent. Please try again later.");
      form.reset();
      status.className = "feedback-status success";
      status.textContent = "Thanks — your feedback has been sent successfully.";
    } catch (error) {
      status.className = "feedback-status error";
      status.textContent = error.message || "Something went wrong. Please try again later.";
    } finally {
      button.disabled = false;
      button.textContent = "Send feedback";
    }
  });
})();