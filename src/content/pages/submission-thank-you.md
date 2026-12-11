---
nanoid: "LuWCDLV"
title: Thank You for Your Submission
permalink: /submission/thank-you/
---

Thank you for submitting your journal article or book review. The JCRT editorial team has received your submission and will review its fit with the journal. We appreciate the time and care invested in your work. Please retain your original files and watch your email for correspondence from our editors.

<p id="submission-id-note" class="alert alert-info d-none">Your submission ID is <strong id="submission-id"></strong>. Keep it: you will need it to <a href="/revisions/">submit a revision</a>, and please quote it in any email about this submission.</p>
<script>
  (function () {
    var id;
    try { id = sessionStorage.getItem("jcrtSubmissionId"); } catch (e) {}
    if (!id) return;
    document.getElementById("submission-id").textContent = id;
    document.getElementById("submission-id-note").classList.remove("d-none");
  })();
</script>
