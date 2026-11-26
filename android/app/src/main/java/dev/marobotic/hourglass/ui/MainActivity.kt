package dev.marobotic.hourglass.ui

import androidx.compose.animation.togetherWith
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import dev.marobotic.hourglass.data.Updates
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.border
import androidx.compose.ui.graphics.RectangleShape

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.StickyNote2
import androidx.compose.material.icons.outlined.HourglassBottom
import androidx.compose.material.icons.outlined.Alarm
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.HourglassEmpty
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.AddComment
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.border
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import dev.marobotic.hourglass.App
import dev.marobotic.hourglass.core.Dates
import dev.marobotic.hourglass.core.Occ
import dev.marobotic.hourglass.data.Repo
import kotlinx.coroutines.delay
import org.json.JSONObject

sealed interface Route {
    data class NoteR(val id: String) : Route
    data class CourseR(val id: String) : Route
    data object AssistantR : Route
}

// Sheets and dialogs any screen can open.
class Sheets {
    var event by mutableStateOf<Pair<JSONObject?, Map<String, Any?>>?>(null)
    var course by mutableStateOf<Pair<Boolean, JSONObject?>?>(null)
    var session by mutableStateOf<Occ?>(null)
    var alarm by mutableStateOf(false)
    var reminder by mutableStateOf<Pair<Boolean, JSONObject?>?>(null)
    var settings by mutableStateOf(false)
    var confirm by mutableStateOf<Triple<String, String, () -> Unit>?>(null)
}

// The five tabs (round 5 phone): Now, Schedule, Notes, Drive, Time. The assistant and Settings are icons in the top
// bar. open_tab "reminders": the Time tab's Reminders page.
const val TAB_NOW = 0
const val TAB_SCHEDULE = 1
const val TAB_NOTES = 2
const val TAB_DRIVE = 3
const val TAB_TIME = 4
const val REMINDERS_TAB = 41
const val DRIVE_TAB = 42

class Nav(val repo: Repo) {
    val stack = mutableStateListOf<Route>()
    var tab by mutableStateOf(0)
    // The page inside a grouped tab: Schedule (Week, Attendance) and Time
    // (Alarms, Reminders, Timers, Clock).
    var scheduleSub by mutableStateOf(0)
    var timeSub by mutableStateOf(0)
    var newMenu by mutableStateOf(false)
    val sheets = Sheets()
    fun push(r: Route) { stack.add(r) }
    fun pop() { if (stack.isNotEmpty()) stack.removeAt(stack.lastIndex) }
    fun openNote(n: JSONObject) = push(Route.NoteR(n.optString("id")))
    fun sessionNote(occ: Occ, existing: List<JSONObject>) {
        if (existing.isNotEmpty()) openNote(existing[0])
        else openNote(repo.addNote(occ.courseId, occ.session, occ.eventId))
    }
}

class MainActivity : ComponentActivity() {
    // The share screen's "Open Drive" / "Open Notes" asks for a tab.
    private val openTab = mutableStateOf<Int?>(null)
    private fun tabOf(i: android.content.Intent?) = when (i?.getStringExtra("open_tab")) { "notes" -> TAB_NOTES; "drive" -> DRIVE_TAB; "reminders" -> REMINDERS_TAB; else -> null }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        tabOf(intent)?.let { openTab.value = it }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        val repo = App.repo(this)
        openTab.value = tabOf(intent)
        setContent { HourglassTheme { HourglassApp(repo, requestedTab = openTab) } }
    }

    override fun onResume() {
        super.onResume()
        App.repo(this).syncNow()
    }
}

@Composable
fun HourglassApp(repo: Repo, initialTab: Int = 0, initialRoute: Route? = null, requestedTab: androidx.compose.runtime.MutableState<Int?>? = null, initialSub: Int = 0) {
    val nav = remember { Nav(repo).apply { tab = initialTab; scheduleSub = if (initialTab == TAB_SCHEDULE) initialSub else 0; timeSub = if (initialTab == TAB_TIME) initialSub else 0; initialRoute?.let { push(it) } } }
    LaunchedEffect(requestedTab?.value) {
        requestedTab?.value?.let {
            nav.stack.clear()
            when (it) {
                REMINDERS_TAB -> { nav.tab = TAB_TIME; nav.timeSub = 1 }
                DRIVE_TAB -> nav.tab = TAB_DRIVE
                else -> nav.tab = it
            }
            requestedTab.value = null
        }
    }
    val version by repo.store.version.collectAsState()
    var clock by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) { while (true) { delay(1000); clock = System.currentTimeMillis() } }
    val sync by repo.sync.collectAsState()
    // Device preferences drive the shared formatters.
    Dates.h24 = repo.h24
    Dates.firstDay = repo.firstDay

    BackHandler(enabled = nav.stack.isNotEmpty() || nav.tab != 0) { if (nav.stack.isNotEmpty()) nav.pop() else nav.tab = 0 }

    // Read version so signing in (a store change) leaves this page.
    if (version >= 0 && repo.needsSignIn) { LoginScreen(repo); return }

    Box(Modifier.fillMaxSize().background(HColors.bg)) {
        val top = nav.stack.lastOrNull()
        when (top) {
            is Route.NoteR -> NoteScreen(nav, top.id, version)
            is Route.CourseR -> Box(Modifier.statusBarsPadding()) { NotesScreen(nav, version, top.id, onBack = { nav.pop() }) }
            is Route.AssistantR -> AssistantScreen(nav)
            null -> Column(Modifier.fillMaxSize()) {
                // The top bar (round 5 phone): the logo and Hourglass, then the assistant and Settings.
                TopBar(nav, Modifier.statusBarsPadding())
                // Alarms can only take over the screen with this permission (Android 14+).
                val ctx = androidx.compose.ui.platform.LocalContext.current
                val fsiOk = remember(clock / 5000) {
                    Build.VERSION.SDK_INT < 34 || runCatching { ctx.getSystemService(android.app.NotificationManager::class.java).canUseFullScreenIntent() }.getOrDefault(true)
                }
                if (!fsiOk) Row(
                    Modifier.fillMaxWidth().background(HColors.accent.copy(alpha = 0.2f)).clickable {
                        ctx.startActivity(android.content.Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, android.net.Uri.parse("package:" + ctx.packageName)))
                    }.padding(horizontal = 16.dp, vertical = 10.dp),
                ) { T("Allow full-screen alarms so they show over the lock screen", 13) }
                // A newer Hourglass is on marobotic.dev (Updates.kt).
                val upd by Updates.state.collectAsState()
                LaunchedEffect(Unit) { Updates.check() }
                val updScope = rememberCoroutineScope()
                upd.available?.let { a ->
                    val allowed = Updates.canInstall(ctx)
                    Row(
                        Modifier.fillMaxWidth().background(HColors.teal.copy(alpha = 0.18f)).clickable(enabled = !upd.downloading) {
                            if (!allowed) Updates.allowInstalls(ctx) else updScope.launch { Updates.install(ctx) }
                        }.padding(horizontal = 16.dp, vertical = 10.dp),
                    ) {
                        T(when {
                            upd.downloading -> "Downloading Hourglass ${a.version}…  ${(upd.progress * 100).toInt()}%"
                            upd.error != null -> "${upd.error}. Tap to try again"
                            !allowed -> "Hourglass ${a.version} is ready. Tap to allow installing it"
                            else -> "Hourglass ${a.version} is ready. Tap to install"
                        }, 13)
                    }
                }
                // The tab you go to rises in (260 ms, from 8 dp below: REDESIGN §4).
                Box(Modifier.weight(1f)) {
                    androidx.compose.animation.AnimatedContent(
                        nav.tab, Modifier.fillMaxSize(), label = "tab",
                        transitionSpec = {
                            (androidx.compose.animation.fadeIn(HMotion.page()) + androidx.compose.animation.slideInVertically(HMotion.pageOffset()) { 24 }) togetherWith
                                androidx.compose.animation.fadeOut(androidx.compose.animation.core.tween(90))
                        },
                    ) { tab ->
                        Box(Modifier.fillMaxSize()) {
                            when (tab) {
                                TAB_NOW -> NowScreen(nav, version, clock)
                                TAB_SCHEDULE -> Column(Modifier.fillMaxSize()) {
                                    SubTabs(listOf("Week", "Attendance"), nav.scheduleSub) { nav.scheduleSub = it }
                                    Box(Modifier.weight(1f)) {
                                        if (nav.scheduleSub == 0) ScheduleScreen(nav, version, clock) else AttendanceScreen(nav, version, clock)
                                    }
                                }
                                TAB_NOTES -> NotesScreen(nav, version)
                                TAB_DRIVE -> DriveScreen(nav, version)
                                else -> Column(Modifier.fillMaxSize()) {
                                    SubTabs(listOf("Alarms", "Reminders", "Timers", "Clock"), nav.timeSub) { nav.timeSub = it }
                                    Box(Modifier.weight(1f)) {
                                        when (nav.timeSub) {
                                            0 -> TimeScreen(nav, version, clock)
                                            1 -> RemindersScreen(nav, version, clock)
                                            2 -> TimersScreen(nav, version, clock)
                                            else -> ClockScreen(nav, version, clock)
                                        }
                                    }
                                }
                            }
                        }
                    }
                    // The floating New button on Now (note, event, course, alarm, reminder, timer). Notes has its own
                    // Take a note and Schedule its own +, so no screen shows two.
                    if (nav.tab == TAB_NOW) NewSquare(Modifier.align(Alignment.BottomEnd).padding(16.dp), "New") { nav.newMenu = true }
                }
                TabBar(nav)
            }
        }
        BurstLayer()
        // Above the tab bar (or the bottom of a note): the upload panel.
        UploadPanel(repo, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = if (top == null) 64.dp else 0.dp))
        SheetHost(nav, version)
        NewMenu(nav)
    }
}

// The top bar on every tab: the pixel logo and Hourglass, then the assistant and Settings (44 dp targets).
@Composable
private fun TopBar(nav: Nav, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().height(56.dp).padding(start = 16.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        PixelLogo(2.dp, alive = true)
        Spacer(Modifier.width(10.dp))
        T("Hourglass", 18, bold = true, maxLines = 1)
        Grow()
        IconButton({ nav.push(Route.AssistantR) }) { Icon(Icons.Outlined.AddComment, "Assistant", tint = HColors.soft, modifier = Modifier.size(22.dp)) }
        IconButton({ nav.sheets.settings = true }) { Icon(Icons.Outlined.Settings, "Settings", tint = HColors.soft, modifier = Modifier.size(22.dp)) }
    }
}

// Square tab bar (Material's has a pill indicator): five tabs, and a 2 x 24 accent bar with a soft red glow on top of
// the current one that slides between tabs (260 ms, the desktop's --t-tab).
@Composable
private fun TabBar(nav: Nav) {
    val items = listOf("Now" to Icons.Outlined.Schedule, "Schedule" to Icons.Outlined.CalendarMonth, "Notes" to Icons.Outlined.Description, "Drive" to Icons.Outlined.Folder, "Time" to Icons.Outlined.Alarm)
    Column(Modifier.fillMaxWidth().background(HColors.surface).navigationBarsPadding()) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(HColors.border))
        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth()) {
            val cell = maxWidth / items.size
            val x by androidx.compose.animation.core.animateDpAsState(cell * nav.tab + (cell - 24.dp) / 2, HMotion.indicator(), label = "tab-bar")
            Row(Modifier.fillMaxWidth().height(64.dp)) {
                for ((i, it) in items.withIndex()) {
                    val on = nav.tab == i
                    val tint by androidx.compose.animation.animateColorAsState(if (on) HColors.fg else HColors.muted, HMotion.quickColor(), label = "tab-ink")
                    Column(
                        Modifier.weight(1f).fillMaxHeight().clickable { nav.stack.clear(); nav.tab = i },
                        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
                    ) {
                        Icon(it.second, it.first, tint = tint, modifier = Modifier.size(24.dp))
                        Spacer(Modifier.height(4.dp))
                        T(it.first, 12, tint, bold = on, maxLines = 1)
                    }
                }
            }
            Glow(Modifier.offset(x = x - 8.dp, y = (-4).dp), 40.dp, 10.dp)
            Box(Modifier.offset(x = x).width(24.dp).height(2.dp).background(HColors.accent))
        }
    }
}

// A soft red glow (what is current or live): a radial wash, drawn under the thing it lights.
@Composable
fun Glow(modifier: Modifier, w: androidx.compose.ui.unit.Dp, h: androidx.compose.ui.unit.Dp, alpha: Float = 0.45f) {
    androidx.compose.foundation.Canvas(modifier.size(w, h)) {
        drawOval(androidx.compose.ui.graphics.Brush.radialGradient(listOf(HColors.accent.copy(alpha = alpha), androidx.compose.ui.graphics.Color.Transparent), center = center, radius = size.width / 2))
    }
}

@Composable
private fun NewButton(modifier: Modifier, onClick: () -> Unit) {
    val press = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    val down by press.collectIsPressedAsState()
    val scale by androidx.compose.animation.core.animateFloatAsState(if (down) 0.94f else 1f, HMotion.press(), label = "new-press")
    Box(
        modifier.size(52.dp).graphicsLayer { scaleX = scale; scaleY = scale }.shadow(10.dp, RectangleShape).background(HColors.accent)
            .clickable(interactionSource = press, indication = null, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(Icons.Outlined.Add, "New", tint = androidx.compose.ui.graphics.Color.White, modifier = Modifier.size(26.dp)) }
}

// The New menu (the desktop's New button): a bottom sheet that slides up over a scrim.
@Composable
private fun NewMenu(nav: Nav) {
    androidx.compose.animation.AnimatedVisibility(nav.newMenu, enter = androidx.compose.animation.fadeIn(HMotion.sheet()), exit = androidx.compose.animation.fadeOut(HMotion.exit())) {
        Box(Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.Black.copy(alpha = 0.55f)).clickable(interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, indication = null) { nav.newMenu = false })
    }
    androidx.compose.animation.AnimatedVisibility(
        nav.newMenu, Modifier.fillMaxSize(),
        enter = androidx.compose.animation.slideInVertically(HMotion.sheetOffset()) { it },
        exit = androidx.compose.animation.slideOutVertically(HMotion.exitOffset()) { it },
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
            Column(Modifier.fillMaxWidth().background(HColors.surface).border(1.dp, HColors.border).navigationBarsPadding().padding(vertical = 8.dp)) {
                Box(Modifier.align(Alignment.CenterHorizontally).padding(vertical = 6.dp).width(36.dp).height(4.dp).background(HColors.surface3))
                T("NEW", 11, HColors.faint, bold = true, spacing = 1.4, modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp))
                val repo = nav.repo
                val items: List<Triple<String, androidx.compose.ui.graphics.vector.ImageVector, () -> Unit>> = listOf(
                    Triple("Note", Icons.Outlined.StickyNote2) { nav.openNote(repo.addNote(null, java.time.LocalDate.now(repo.zone), null)) },
                    Triple("Event", Icons.Outlined.CalendarMonth) { nav.sheets.event = null to emptyMap() },
                    Triple("Course", Icons.Outlined.Folder) { nav.sheets.course = true to null },
                    Triple("Alarm", Icons.Outlined.Alarm) { nav.sheets.alarm = true },
                    Triple("Reminder", Icons.Outlined.NotificationsNone) { nav.sheets.reminder = true to null },
                    Triple("Timer", Icons.Outlined.HourglassEmpty) { nav.tab = TAB_TIME; nav.timeSub = 2 },
                )
                for ((label, ic, run) in items) Row(
                    Modifier.fillMaxWidth().clickable { nav.newMenu = false; run() }.height(52.dp).padding(horizontal = 20.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(ic, null, tint = HColors.muted, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(16.dp))
                    T(label, 15)
                }
            }
        }
    }
    BackHandler(enabled = nav.newMenu) { nav.newMenu = false }
}

// Signed out, this is the whole app: sign in or create an account. Same page
// as the Jukebox phone app's (one account for both), in Hourglass colours.
private val EMAIL = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")

@Composable
fun LoginScreen(repo: Repo) {
    var creating by remember { mutableStateOf(false) }
    var forgot by remember { mutableStateOf(false) } // "Forgot password?": email only, sends a reset link
    var notice by remember { mutableStateOf(repo.sessionEnded) }
    var email by remember { mutableStateOf(repo.account ?: "") }
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }

    // Checked here first, so the common mistakes never make a round trip.
    fun submit() {
        if (busy) return
        val e = email.trim()
        notice = null
        if (forgot) {
            problem = if (!EMAIL.matches(e)) "Enter a valid email address." else null
            if (problem != null) return
            busy = true
            repo.forgotPassword(e) { err ->
                busy = false
                problem = err
                if (err == null) notice = "If $e has an account, a reset link is on its way. Open it on any device; it works for one hour."
            }
            return
        }
        problem = when {
            !EMAIL.matches(e) -> "Enter a valid email address."
            password.length < 8 -> "The password needs at least 8 characters."
            creating && confirm != password -> "The passwords do not match."
            else -> null
        }
        if (problem != null) return
        busy = true
        val done: (String?) -> Unit = { busy = false; problem = it }
        if (creating) repo.register(e, password, done) else repo.signIn(e, password, done)
    }

    Box(
        Modifier.fillMaxSize().background(HColors.bg).statusBarsPadding().navigationBarsPadding().imePadding()
            .verticalScroll(androidx.compose.foundation.rememberScrollState()),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier.widthIn(max = 440.dp).fillMaxWidth().padding(horizontal = 24.dp, vertical = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            PixelLogo(7.dp)
            Spacer(Modifier.height(16.dp))
            LoginText("Hourglass", 22.sp, HColors.fg, bold = true)
            Spacer(Modifier.height(6.dp))
            LoginText("Your schedule and notes, on every device", 14.sp, HColors.muted)
            Spacer(Modifier.height(28.dp))

            fun mode(create: Boolean, lost: Boolean) { creating = create; forgot = lost; problem = null; notice = null }
            if (forgot) {
                LoginText(
                    "Forgot your password? Enter your email and we'll send you a link to choose a new one.",
                    14.sp, HColors.fg, modifier = Modifier.fillMaxWidth(), align = TextAlign.Start,
                )
            } else ModeSwitch(creating) { mode(it, false) }
            Spacer(Modifier.height(22.dp))

            LoginField("Email", email, { email = it; problem = null }, keyboard = KeyboardType.Email, last = forgot, onDone = ::submit)
            if (!forgot) {
            Spacer(Modifier.height(14.dp))
            LoginField(
                "Password", password, { password = it; problem = null },
                keyboard = KeyboardType.Password, hidden = !showPassword,
                trailing = if (showPassword) "Hide" else "Show", onTrailing = { showPassword = !showPassword },
                last = !creating, onDone = ::submit,
            )
            if (creating) {
                Spacer(Modifier.height(14.dp))
                LoginField("Confirm password", confirm, { confirm = it; problem = null }, keyboard = KeyboardType.Password, hidden = !showPassword, last = true, onDone = ::submit)
            }
            if (!creating) {
                Spacer(Modifier.height(10.dp))
                LoginText(
                    "Forgot password?", 13.sp, HColors.muted,
                    modifier = Modifier.align(Alignment.End).clickable { mode(false, true) }.padding(vertical = 4.dp),
                )
            }
            Spacer(Modifier.height(8.dp))
            LoginText(
                if (creating) "At least 8 characters." else "The same account as Jukebox. Your other devices use it too.",
                12.sp, HColors.muted, modifier = Modifier.fillMaxWidth(), align = TextAlign.Start,
            )
            }
            notice?.let {
                Spacer(Modifier.height(14.dp))
                LoginText(it, 13.sp, HColors.teal, modifier = Modifier.fillMaxWidth(), align = TextAlign.Start)
            }
            problem?.let {
                Spacer(Modifier.height(14.dp))
                LoginText(it, 13.sp, HColors.accent, modifier = Modifier.fillMaxWidth(), align = TextAlign.Start)
            }
            Spacer(Modifier.height(22.dp))
            PrimaryButton(
                text = when {
                    forgot && busy -> "Sending…"
                    forgot -> "Send reset link"
                    busy && creating -> "Creating account…"
                    busy -> "Signing in…"
                    creating -> "Create account"
                    else -> "Sign in"
                },
                enabled = !busy, onClick = ::submit,
            )
            Spacer(Modifier.height(18.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                LoginText(if (forgot) "Remembered it? " else if (creating) "Already have an account? " else "New here? ", 14.sp, HColors.muted)
                LoginText(
                    if (forgot || creating) "Sign in" else "Create an account", 14.sp, HColors.accent, bold = true,
                    modifier = Modifier.clickable { mode(!creating && !forgot, false) },
                )
            }
        }
    }
}

@Composable
private fun LoginText(text: String, size: TextUnit, color: Color, bold: Boolean = false, modifier: Modifier = Modifier, align: TextAlign = TextAlign.Center) {
    Text(text = text, color = color, fontFamily = UiFont, fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal, fontSize = size, textAlign = align, modifier = modifier)
}

/** The two-way Sign in / Create account switch. */
@Composable
private fun ModeSwitch(creating: Boolean, onChange: (Boolean) -> Unit) {
    val shape = RoundedCornerShape(10.dp)
    Row(Modifier.fillMaxWidth().height(44.dp).clip(shape).background(HColors.surface).border(1.dp, HColors.border, shape).padding(4.dp)) {
        for ((label, value) in listOf("Sign in" to false, "Create account" to true)) {
            val on = creating == value
            Box(
                Modifier.weight(1f).fillMaxSize().clip(RoundedCornerShape(7.dp)).background(if (on) HColors.surface2 else Color.Transparent).clickable { onChange(value) },
                contentAlignment = Alignment.Center,
            ) { LoginText(label, 14.sp, if (on) HColors.fg else HColors.muted, bold = on) }
        }
    }
}

@Composable
private fun LoginField(
    label: String, value: String, onChange: (String) -> Unit, keyboard: KeyboardType,
    hidden: Boolean = false, trailing: String? = null, onTrailing: () -> Unit = {}, last: Boolean = false, onDone: () -> Unit = {},
) {
    val shape = RoundedCornerShape(10.dp)
    Column(Modifier.fillMaxWidth()) {
        LoginText(label, 13.sp, HColors.fg, modifier = Modifier.padding(start = 2.dp, bottom = 6.dp))
        Row(
            Modifier.fillMaxWidth().height(52.dp).clip(shape).background(HColors.surface).border(1.dp, HColors.border, shape).padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BasicTextField(
                value = value, onValueChange = onChange, singleLine = true,
                textStyle = TextStyle(color = HColors.fg, fontFamily = UiFont, fontSize = 16.sp),
                cursorBrush = SolidColor(HColors.accent),
                visualTransformation = if (hidden) PasswordVisualTransformation() else VisualTransformation.None,
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false,
                    keyboardType = keyboard, imeAction = if (last) ImeAction.Done else ImeAction.Next,
                ),
                keyboardActions = KeyboardActions(onDone = { onDone() }),
                modifier = Modifier.weight(1f),
            )
            if (trailing != null) {
                Spacer(Modifier.width(10.dp))
                LoginText(trailing, 13.sp, HColors.muted, modifier = Modifier.clickable(onClick = onTrailing))
            }
        }
    }
}

@Composable
private fun PrimaryButton(text: String, enabled: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(10.dp)
    Box(
        Modifier.fillMaxWidth().height(52.dp).clip(shape).background(if (enabled) HColors.accent else HColors.accent.copy(alpha = 0.45f)).clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (!enabled) androidx.compose.material3.CircularProgressIndicator(Modifier.size(14.dp), color = Color.White, strokeWidth = 2.dp)
            LoginText(text, 16.sp, Color.White, bold = true)
        }
    }
}

// The pages of a grouped tab, as an underlined row like the tab bar's.
@Composable
fun SubTabs(items: List<String>, selected: Int, onSelect: (Int) -> Unit) {
    // A page's own tabs (Week | Attendance; Alarms | Reminders | Timers | Clock): the label, and one red bar that
    // slides under the current one over a hairline.
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        val cell = maxWidth / items.size
        val x by androidx.compose.animation.core.animateDpAsState(cell * selected + 16.dp, HMotion.indicator(), label = "sub-tab")
        Column(Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth().height(44.dp)) {
                for ((i, label) in items.withIndex()) {
                    val on = i == selected
                    val tint by androidx.compose.animation.animateColorAsState(if (on) HColors.fg else HColors.muted, HMotion.quickColor(), label = "sub-ink")
                    Box(Modifier.weight(1f).fillMaxHeight().clickable { onSelect(i) }, contentAlignment = Alignment.Center) {
                        T(label, 14, tint, bold = on, maxLines = 1)
                    }
                }
            }
            Box(Modifier.fillMaxWidth().height(1.dp).background(HColors.border))
        }
        Box(Modifier.offset(x = x, y = 42.dp).width(cell - 32.dp).height(2.dp).background(HColors.accent))
    }
}
