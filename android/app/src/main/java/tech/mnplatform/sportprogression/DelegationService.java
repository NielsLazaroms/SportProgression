package tech.mnplatform.sportprogression;

import android.app.Notification;
import android.os.SystemClock;
import android.widget.RemoteViews;

/**
 * Lets Chrome hand the site's notifications (the rest timer) to the app, so
 * Android shows them as Iron Pulse, with its own icon and notification
 * settings, instead of under Chrome. Same setup as Bubblewrap's template.
 *
 * A web notification cannot count down by itself, so the app does it: the
 * site gives the running rest notification its end time as timestamp
 * ("when"), and a "when" in the future turns into a big live countdown
 * (layout/notification_rest.xml). Android ticks it, also with the app closed
 * or the phone locked.
 */
public class DelegationService extends
        com.google.androidbrowserhelper.trusted.DelegationService {

    @Override
    public void onCreate() {
        super.onCreate();
    }

    @Override
    public boolean onNotifyNotificationWithChannel(
            String platformTag, int platformId, Notification notification, String channelName) {
        return super.onNotifyNotificationWithChannel(
                platformTag, platformId, withCountdown(notification), channelName);
    }

    /**
     * Only the running rest has an end time in the future; "Rest over" and
     * others stay as they are. The rest gets a big countdown as its content
     * (the site's "2:00 rest" text cannot tick), with the site's title
     * ("Rest until 18:06") next to it.
     */
    private Notification withCountdown(Notification notification) {
        long when = notification.when;
        if (when <= System.currentTimeMillis() + 1000) return notification;
        CharSequence title = notification.extras.getCharSequence(Notification.EXTRA_TITLE);
        try {
            // One view per place: Android may lay out the small and the
            // expanded notification separately.
            return Notification.Builder.recoverBuilder(this, notification)
                    .setStyle(new Notification.DecoratedCustomViewStyle())
                    .setCustomContentView(countdownView(when, title))
                    .setCustomBigContentView(countdownView(when, title))
                    // The big countdown says it all: no second one in the header.
                    .setShowWhen(false)
                    .build();
        } catch (RuntimeException e) {
            // Could not rebuild it: show the notification as the site sent it.
            return notification;
        }
    }

    private RemoteViews countdownView(long when, CharSequence title) {
        // Chronometer counts on the uptime clock, not on the wall clock.
        long base = SystemClock.elapsedRealtime() + (when - System.currentTimeMillis());
        RemoteViews view = new RemoteViews(getPackageName(), R.layout.notification_rest);
        view.setChronometer(R.id.rest_countdown, base, null, true);
        view.setChronometerCountDown(R.id.rest_countdown, true);
        view.setTextViewText(R.id.rest_title, title != null ? title : "");
        return view;
    }
}
