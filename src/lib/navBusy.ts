/** Mark: lets small helpers ask "is a screen change still loading?" without importing the router (avoids a cycle). */
let busy: () => boolean = () => false
export const setNavBusy = (fn: () => boolean) => { busy = fn }
export const navBusy = () => busy()
