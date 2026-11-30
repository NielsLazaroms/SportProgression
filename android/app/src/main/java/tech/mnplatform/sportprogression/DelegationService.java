package tech.mnplatform.sportprogression;

/**
 * Lets Chrome hand the site's notifications (the rest timer) to the app, so
 * Android shows them as Iron Pulse, with its own icon and notification
 * settings, instead of under Chrome. Same setup as Bubblewrap's template.
 */
public class DelegationService extends
        com.google.androidbrowserhelper.trusted.DelegationService {
    @Override
    public void onCreate() {
        super.onCreate();
    }
}
