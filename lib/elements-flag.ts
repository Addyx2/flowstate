// Gateway and Peak are hidden while the pilot runs (D54): no sidebar list, no
// screens, no Peak screen in the carer app and no events sent to Canvas. The
// code and each organisation's switch stay as they are. Set
// NEXT_PUBLIC_ELEMENTS_ON=1 (then redeploy) to show them again. No other
// imports, so the sidebar can use it too.
export const elementsOn = (): boolean =>
  process.env.NEXT_PUBLIC_ELEMENTS_ON === "1";
