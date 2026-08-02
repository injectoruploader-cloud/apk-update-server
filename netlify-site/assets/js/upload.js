/**
 * assets/js/upload.js — replaces admin/upload.php + assets/js/chunk-upload.js
 * + admin/upload_handler.php.
 *
 * Two phases, both reflected in the same progress bar:
 *  1. Client-side SHA256 of the file (hash-wasm, streamed in 64MB slices —
 *     never loads the whole file into memory, works fine up to 10GB).
 *  2. Resumable upload straight to the Supabase Storage "apks" bucket via
 *     the TUS protocol (tus-js-client). Interrupted uploads can resume.
 *
 * On success, a row is inserted into "updates" as an unpublished draft —
 * same behavior as the PHP version: nothing goes live until you hit
 * Publish on the Version Manager page.
 */
(async function () {
  const user = await requireLogin("upload.html");
  if (!user) return;

  const BUCKET = "apks";
  const HASH_CHUNK = 64 * 1024 * 1024; // 64MB read slices for hashing

  const startBtn = document.getElementById("startUpload");
  const progressWrap = document.getElementById("progressWrap");
  const progressPhase = document.getElementById("progressPhase");
  const progressPct = document.getElementById("progressPct");
  const uploadBar = document.getElementById("uploadBar");
  const uploadStatus = document.getElementById("uploadStatus");

  function setProgress(phaseLabel, pct) {
    progressPhase.textContent = phaseLabel;
    progressPct.textContent = `${pct.toFixed(0)}%`;
    uploadBar.style.width = `${pct}%`;
  }

  async function hashFile(file) {
    const hasher = await hashwasm.createSHA256();
    hasher.init();
    let offset = 0;
    while (offset < file.size) {
      const slice = file.slice(offset, offset + HASH_CHUNK);
      const buf = await slice.arrayBuffer();
      hasher.update(new Uint8Array(buf));
      offset += HASH_CHUNK;
      const pct = Math.min(100, (offset / file.size) * 100);
      setProgress("Hashing file (SHA256)...", pct * 0.5); // first half of bar
      uploadStatus.textContent = `Hashed ${humanSize(Math.min(offset, file.size))} / ${humanSize(file.size)}`;
    }
    return hasher.digest("hex");
  }

  function uploadFile(file, objectName, session) {
    return new Promise((resolve, reject) => {
      const upload = new tus.Upload(file, {
        endpoint: `${SUPABASE_URL}/storage/v1/upload/resumable`,
        retryDelays: [0, 3000, 5000, 10000, 20000],
        headers: {
          authorization: `Bearer ${session.access_token}`,
          "x-upsert": "true",
        },
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        metadata: {
          bucketName: BUCKET,
          objectName: objectName,
          contentType: "application/vnd.android.package-archive",
          cacheControl: "3600",
        },
        chunkSize: 6 * 1024 * 1024, // required fixed value for Supabase Storage TUS
        onError: (error) => reject(error),
        onProgress: (bytesUploaded, bytesTotal) => {
          const pct = (bytesUploaded / bytesTotal) * 100;
          setProgress("Uploading to storage...", 50 + pct * 0.5); // second half of bar
          uploadStatus.textContent = `Uploaded ${humanSize(bytesUploaded)} / ${humanSize(bytesTotal)}`;
        },
        onSuccess: () => resolve(),
      });

      upload.findPreviousUploads().then((previous) => {
        if (previous.length) upload.resumeFromPreviousUpload(previous[0]);
        upload.start();
      });
    });
  }

  startBtn.addEventListener("click", async () => {
    const versionName = document.getElementById("version_name").value.trim();
    const versionCode = parseInt(document.getElementById("version_code").value, 10);
    const minVersion = parseInt(document.getElementById("minimum_version").value, 10) || 0;
    const packageName = document.getElementById("package_name").value.trim() || null;
    const channel = document.getElementById("channel").value;
    const forceUpdate = document.getElementById("force_update").value === "1";
    const releaseNotes = document.getElementById("release_notes").value;
    const fileInput = document.getElementById("apk_file");
    const file = fileInput.files[0];

    if (!versionName || !versionCode || !file) {
      showFlash("danger", "Please fill in version name, version code, and choose an APK file.");
      return;
    }

    startBtn.disabled = true;
    progressWrap.classList.remove("d-none");

    try {
      const { data: { session } } = await sb.auth.getSession();

      const sha256 = await hashFile(file);

      const objectName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      await uploadFile(file, objectName, session);

      const { error: insertError } = await sb.from("updates").insert({
        version_name: versionName,
        version_code: versionCode,
        minimum_version: minVersion,
        package_name: packageName,
        release_notes: releaseNotes,
        channel: channel,
        apk_file: objectName,
        apk_size: file.size,
        sha256: sha256,
        published: false,
        force_update: forceUpdate,
        active: true,
      });

      if (insertError) throw insertError;

      sessionStorage.setItem(
        "flash",
        JSON.stringify({ type: "success", message: "APK uploaded. Review it in Version Manager and click Publish to go live." })
      );
      window.location.href = "versions.html";
    } catch (err) {
      showFlash("danger", `Upload failed: ${err.message || err}`);
      startBtn.disabled = false;
    }
  });
})();
