export { BanOptions } from "#ban.js";
export interface Ban {
    /** key to ban, could be IP, user ID, or other identifier */
    key: string;
    /** when the ban expires */
    expires: number;
}
export interface StoreOptions {
    /** if string then human time, e.g. 2hours, or if number seconds */
    expires?: string | number;
    /** additional props */
    [key: string]: any;
}
export interface Store {
    constructor(opts: StoreOptions): any;
    /** increments then banned key */
    incr(key: string, expires?: number): Promise<number>;
    /** Get number of active bans for a specific key */
    get(key: string): Promise<number>;
    /** Get number of active bans */
    size(): Promise<number>;
    /** Clear all bans (only use for testing) */
    clear(): Promise<number>;
}
