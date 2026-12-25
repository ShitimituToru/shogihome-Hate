import { enableAutoUnmount, mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { isMobileWebApp, isNative } from "@/renderer/ipc/api.js";
import FileMenu from "@/renderer/view/menu/FileMenu.vue";
import { t } from "@/common/i18n/index.js";
import { useStore } from "@/renderer/store/index.js";
import { RecordFileFormat } from "@/common/file/record.js";

vi.mock("@/renderer/ipc/api.js");
vi.mock("virtual:shogihome/build-profile", () => ({
  buildProfile: {
    features: { mobileResearch: true, mobileMateSearch: true, remoteEngine: true },
  },
}));

describe("FileMenu", () => {
  enableAutoUnmount(afterEach);

  beforeAll(() => {
    // jsdom は showModal を実装していない。
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isNative).mockReturnValue(false);
    vi.mocked(isMobileWebApp).mockReturnValue(true);
  });

  const open = async () => {
    const wrapper = mount(FileMenu, { attachTo: document.body });
    await nextTick();
    return wrapper;
  };
  type Wrapper = Awaited<ReturnType<typeof open>>;
  const labels = (wrapper: Wrapper) => wrapper.findAll("button").map((b) => b.text());
  const click = async (wrapper: Wrapper, label: string) => {
    const button = wrapper.findAll("button").find((b) => b.text() === label);
    expect(button, label).toBeDefined();
    await button!.trigger("click");
  };

  it("mobile/main", async () => {
    const wrapper = await open();
    expect(labels(wrapper)).toEqual([
      t.close,
      t.game,
      t.research,
      t.mateSearch,
      t.flipBoard,
      t.clear,
      t.open,
      t.paste,
      t.save,
      t.copy,
      t.others,
      t.settings,
    ]);
    await click(wrapper, t.close);
    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  it("mobile/submenus", async () => {
    const wrapper = await open();
    const pages: [string, string[]][] = [
      [t.save, Object.values(RecordFileFormat).filter((f) => f !== RecordFileFormat.SFEN)],
      [
        t.copy,
        [
          t.copyAsKIF,
          t.copyAsKI2,
          t.copyAsCSA,
          t.copyAsJKF,
          t.copyAsUSI,
          t.copyAsUSEN,
          t.copyAsSFEN,
          t.copyAsBOD,
        ],
      ],
      [t.others, [t.setupPosition, t.share, t.nextMoveProblemCollection]],
      [t.settings, [t.appSettings, t.remoteEngine, t.license]],
    ];
    for (const [title, items] of pages) {
      await click(wrapper, title);
      expect(wrapper.find(".page-title").text()).toBe(title);
      expect(labels(wrapper)[0]).toBe(t.back);
      expect(labels(wrapper).slice(1).sort()).toEqual([...items].sort());
      // 戻るボタンでも、端末の戻る操作 (cancel) でも 1 段だけ戻る。
      if (title === t.copy) {
        wrapper.find("dialog").element.dispatchEvent(new Event("cancel", { cancelable: true }));
        await nextTick();
      } else {
        await click(wrapper, t.back);
      }
      expect(labels(wrapper)[0]).toBe(t.close);
    }
    expect(wrapper.emitted("close")).toBeUndefined();
  });

  it("mobile/save", async () => {
    const saveRecord = vi.spyOn(useStore(), "saveRecord").mockReturnValue();
    const wrapper = await open();
    await click(wrapper, t.save);
    await click(wrapper, RecordFileFormat.KI2);
    expect(saveRecord).toHaveBeenCalledWith({ format: RecordFileFormat.KI2 });
    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  it("mobile/backFromInitialPositionMenu", async () => {
    const wrapper = await open();
    await click(wrapper, t.clear);
    expect(labels(wrapper)).toContain(t.noHandicap);
    await click(wrapper, t.back);
    await nextTick();
    expect(labels(wrapper)).toContain(t.settings);
    expect(wrapper.find("dialog").element.open).toBe(true);
    expect(wrapper.emitted("close")).toBeUndefined();
  });

  it("desktop", async () => {
    vi.mocked(isMobileWebApp).mockReturnValue(false);
    const wrapper = await open();
    // PC 版は 1 画面にすべて並べる。
    expect(labels(wrapper)).toEqual(
      expect.arrayContaining([
        t.back,
        t.clear,
        RecordFileFormat.KIF,
        RecordFileFormat.JKF,
        t.positionImage,
        t.copyAsKIF,
        t.copyAsBOD,
        t.paste,
        t.remoteEngine,
        t.license,
      ]),
    );
    expect(labels(wrapper)).not.toContain(t.settings);
  });
});
