---
nanoid: "qDkyG_v"
title: Thank You for Your Revision
permalink: /revisions/thank-you/
---

Thank you for submitting your revised manuscript. The JCRT editorial team has received it and will be in touch about next steps. Please quote your article ID in any email about this submission.

<p id="revision-id-note" class="alert alert-info d-none">Your revision is filed under article ID <strong id="revision-id"></strong>. Please quote this ID in any email about your article.</p>
<script>
  (function () {
    var id;
    try { id = sessionStorage.getItem("jcrtRevisionId"); } catch (e) {}
    if (!id) return;
    document.getElementById("revision-id").textContent = id;
    document.getElementById("revision-id-note").classList.remove("d-none");
  })();
</script>
