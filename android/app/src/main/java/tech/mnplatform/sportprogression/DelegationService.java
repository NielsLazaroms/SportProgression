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
 * or the phone locked. At the end time RestOverReceiver swaps the countdown
 * for "Rest over, next set!", so it never runs below zero while the site is
 * still asleep in the background.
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
        boolean running = notification.when > System.currentTimeMillis() + 1000;
        Notification shownAs = running ? withCountdown(notification) : withLogo(notification);
        boolean shown = super.onNotifyNotificationWithChannel(
                platformTag, platformId, shownAs, channelName);
        if (shown && running) {
            RestOverReceiver.schedule(this, platformTag, platformId, notification.when);
        }
        return shown;
    }

    /**
     * The Iron Pulse logo as small icon (status bar, notification header), for
     * notifications without a countdown; withCountdown sets it itself. The
     * icon is a PNG per density, because Chrome also asks for it as a bitmap
     * (BitmapFactory.decodeResource returns null for a vector drawable).
     */
    private Notification withLogo(Notification notification) {
        try {
            return Notification.Builder.recoverBuilder(this, notification)
                    .setSmallIcon(logo(this))
                    // Samsung already shows the logo big on the left; the site's
                    // icon would add a dark square on the right.
                    .setLargeIcon((android.graphics.drawable.Icon) null)
                    .build();
        } catch (RuntimeException e) {
            return notification;
        }
    }

    /**
     * Only for the running rest (an end time in the future). It gets a big
     * countdown as its content (the site's "2:00 rest" text cannot tick). The
     * site's title ("Rest until 18:06") is left out: the countdown says it all.
     */
    private Notification withCountdown(Notification notification) {
        long when = notification.when;
        try {
            // One view per place: Android may lay out the small and the
            // expanded notification separately.
            return Notification.Builder.recoverBuilder(this, notification)
                    .setSmallIcon(logo(this))
                    // Samsung already shows the logo big on the left; the site's
                    // icon would add a dark square on the right.
                    .setLargeIcon((android.graphics.drawable.Icon) null)
                    .setStyle(new Notification.DecoratedCustomViewStyle())
                    .setCustomContentView(countdownView(when))
                    .setCustomBigContentView(countdownView(when))
                    // The big countdown says it all: no second one in the header.
                    .setShowWhen(false)
                    .build();
        } catch (RuntimeException e) {
            // Could not rebuild it: show the notification as the site sent it.
            return withLogo(notification);
        }
    }

    /**
     * The small icon, explicitly from this app. A builder recovered from
     * Chrome's notification works in Chrome's name, so setSmallIcon(id) made
     * an icon for that id in Chrome's package: some other image, which the
     * status bar showed as a white bar.
     */
    static android.graphics.drawable.Icon logo(android.content.Context context) {
        return android.graphics.drawable.Icon.createWithResource(
                context.getPackageName(), R.drawable.ic_notification_icon);
    }

    private RemoteViews countdownView(long when) {
        // Chronometer counts on the uptime clock, not on the wall clock.
        long base = SystemClock.elapsedRealtime() + (when - System.currentTimeMillis());
        RemoteViews view = new RemoteViews(getPackageName(), R.layout.notification_rest);
        view.setChronometer(R.id.rest_countdown, base, null, true);
        view.setChronometerCountDown(R.id.rest_countdown, true);
        return view;
    }
}
