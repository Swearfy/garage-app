/** The name at the top of a page: a long one is set smaller, so it doesn't push everything else off a phone's screen. */
export const LongTitle = ({ children }: { children: string }) => <span className={children.length > 36 ? 'block text-[20px] leading-snug' : undefined}>{children}</span>
