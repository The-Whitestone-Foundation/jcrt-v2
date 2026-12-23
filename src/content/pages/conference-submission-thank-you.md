---
nanoid: "bK60pAa"
title: Thank You for Your Conference Submission
permalink: /conference-submission/thank-you/
---

Thank you for submitting a proposal to JCRT. Two editors will review it, and we will email you their decision.

<p id="conference-id-note" class="alert alert-info d-none">Your submission ID is <strong id="conference-id"></strong>. Please keep it and quote it in any email about this proposal.</p>
<script>
  (function () {
    var id;
    try { id = sessionStorage.getItem("jcrtConferenceId"); } catch (e) {}
    if (!id) return;
    document.getElementById("conference-id").textContent = id;
    document.getElementById("conference-id-note").classList.remove("d-none");
  })();
</script>
