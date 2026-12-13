// JS handle for the local ThunderOcr native module (Android only).
// Returns null where the module is not built in (iOS, web, Expo Go), so
// callers can fall back to pasting text.
import { requireOptionalNativeModule } from 'expo';

export default requireOptionalNativeModule('ThunderOcr');
