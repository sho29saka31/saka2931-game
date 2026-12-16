// Unity(C#)からページ側の JavaScript へ、ゲームの状態を JSON で渡す。
// ページは window.__s29unity(関数)を用意しておく(app/components/unity.ts)。
mergeInto(LibraryManager.library, {
  S29Emit: function (ptr) {
    var s = UTF8ToString(ptr);
    try {
      if (typeof window !== "undefined" && typeof window.__s29unity === "function") window.__s29unity(s);
    } catch (e) {
      console.error(e);
    }
  },
});
