// Polypoid GTA - PSP homebrew prototype
#include <pspkernel.h>
#include <pspdisplay.h>
#include <pspgu.h>
#include <pspgum.h>
#include <pspctrl.h>
#include <pspdebug.h>
#include <math.h>
#include <stdlib.h>

PSP_MODULE_INFO("PolypoidGTA", 0, 1, 0);
PSP_MAIN_THREAD_ATTR(THREAD_ATTR_USER | THREAD_ATTR_VFPU);
PSP_HEAP_SIZE_KB(-1024);

#define CAR_COUNT 10
#define ENEMY_COUNT 12
#define POLICE_COUNT 5
#define MISSION_COUNT 6
#define WORLD_MIN (-105.0f)
#define WORLD_MAX_X 105.0f
#define WORLD_MIN_Z (-105.0f)
#define WORLD_MAX_Z 120.0f

static unsigned int __attribute__((aligned(16))) gulist[262144];

static int exit_callback(int arg1, int arg2, void *common) {
    (void)arg1;
    (void)arg2;
    (void)common;
    sceKernelExitGame();
    return 0;
}

static int callback_thread(SceSize args, void *argp) {
    (void)args;
    (void)argp;
    int cbid = sceKernelCreateCallback("Exit Callback", exit_callback, NULL);
    if (cbid >= 0) {
        sceKernelRegisterExitCallback(cbid);
    }
    sceKernelSleepThreadCB();
    return 0;
}

static void setup_callbacks(void) {
    int thid = sceKernelCreateThread("update_thread", callback_thread, 0x11, 0xFA0, 0, NULL);
    if (thid >= 0) {
        sceKernelStartThread(thid, 0, NULL);
    }
}

typedef struct {
    float x, z, rot, speed;
    unsigned int color;
} Car;

typedef struct {
    float x, z, health;
    int alive;
} Enemy;

// The GU vertex format below contains position only. Keep the CPU layout in
// sync with GU_VERTEX_32BITF; including a color field here corrupts the stride.
typedef struct {
    float x, y, z;
} Vertex;

static float playerX = 0.0f, playerZ = 0.0f, playerRot = 0.0f, jumpY = 0.0f;
static int health = 100, money = 500, wanted = 0;
static int mission = 0, missionKills = 0, missionComplete = 0;
static int inCar = 0, currentCar = 0, weapon = 0, isJumping = 0;
static int damageCooldown = 0;

static Car cars[CAR_COUNT] = {
    {10, 10, 0, 0, 0xFFFF0000}, {30, 30, 0, 0, 0xFFFFFF00},
    {-30, 50, 0, 0, 0xFFFFFFFF}, {-50, -20, 0, 0, 0xFFFF00FF},
    {50, -30, 0, 0, 0xFF0000FF}, {-10, 60, 0, 0, 0xFFFF8000},
    {70, 20, 0, 0, 0xFF00FF00}, {-70, 10, 0, 0, 0xFF808080},
    {20, -50, 0, 0, 0xFF800080}, {-20, -60, 0, 0, 0xFF00FFFF}
};

static Enemy enemies[ENEMY_COUNT];
static Enemy polices[POLICE_COUNT];
static const char *missionNames[MISSION_COUNT] = {
    "1. Homecoming - Go to Ganton", "2. Drive-By - Get in a car",
    "3. Escape Police - Lose stars", "4. Turf War - Kill 5 enemies",
    "5. Bank Robbery - Go to the bank", "6. Final Boss - Go to the beach"
};
static const float missionTargets[MISSION_COUNT][2] = {
    {-70, -70}, {30, 30}, {0, 100}, {0, 0}, {30, -30}, {0, 110}
};
static Vertex __attribute__((aligned(16))) cubeVerts[36];

static void init_cube(void) {
    static const float vertices[8][3] = {
        {-0.5f,-0.5f,-0.5f}, {0.5f,-0.5f,-0.5f},
        {0.5f,0.5f,-0.5f}, {-0.5f,0.5f,-0.5f},
        {-0.5f,-0.5f,0.5f}, {0.5f,-0.5f,0.5f},
        {0.5f,0.5f,0.5f}, {-0.5f,0.5f,0.5f}
    };
    static const int indices[36] = {
        0,2,1, 0,3,2, 4,5,6, 4,6,7,
        0,5,4, 0,1,5, 2,7,6, 2,3,7,
        0,7,3, 0,4,7, 1,6,5, 1,2,6
    };
    int i;
    for (i = 0; i < 36; ++i) {
        cubeVerts[i].x = vertices[indices[i]][0];
        cubeVerts[i].y = vertices[indices[i]][1];
        cubeVerts[i].z = vertices[indices[i]][2];
    }
    sceKernelDcacheWritebackRange(cubeVerts, sizeof(cubeVerts));
}

static void draw_cube(float x, float y, float z, float rotY,
                      float w, float h, float d, unsigned int color) {
    ScePspFVector3 pos = {x, y, z};
    ScePspFVector3 scale = {w, h, d};
    sceGumPushMatrix();
    sceGumTranslate(&pos);
    if (rotY != 0.0f) sceGumRotateY(rotY);
    sceGumScale(&scale);
    sceGuColor(color);
    sceGumDrawArray(GU_TRIANGLES, GU_VERTEX_32BITF | GU_TRANSFORM_3D,
                    36, NULL, cubeVerts);
    sceGumPopMatrix();
}

static void draw_city(void) {
    int i, x, z;
    draw_cube(0, -0.5f, 0, 0, 220, 1, 220, 0xFF30B030);
    draw_cube(0, 0, 110, 0, 220, 0.6f, 30, 0xFFFFFF80);
    for (i = -6; i < 7; ++i) {
        draw_cube(i * 18.0f, 0.05f, 0, 0, 5, 0.1f, 220, 0xFF202020);
        draw_cube(0, 0.05f, i * 18.0f, 0, 220, 0.1f, 5, 0xFF202020);
    }
    static const unsigned int colors[4] = {
        0xFF2080FF, 0xFFFF8020, 0xFF20FF80, 0xFFFF20FF
    };
    for (x = -6; x < 6; ++x) {
        for (z = -6; z < 6; ++z) {
            if (x % 2 == 0 || z % 2 == 0) continue;
            float bx = x * 18.0f, bz = z * 18.0f;
            float dx = bx - playerX, dz = bz - playerZ;
            int colorIndex = (x + z + 10) % 4;
            if (dx * dx + dz * dz > 150.0f * 150.0f) continue;
            float height = 3.0f + (float)(abs(x + z) % 5);
            draw_cube(bx, height / 2.0f, bz, 0, 7, height, 7,
                      colors[colorIndex]);
            draw_cube(bx, height + 0.25f, bz, 0, 5, 0.5f, 5, 0xFF0000FF);
        }
    }
    for (i = 0; i < 25; ++i) {
        float tx = -100.0f + i * 8.0f;
        float tz = -80.0f + (float)((i * 13) % 160);
        float dx = tx - playerX, dz = tz - playerZ;
        if (dx * dx + dz * dz > 150.0f * 150.0f) continue;
        draw_cube(tx, 0.75f, tz, 0, 0.4f, 1.5f, 0.4f, 0xFF804020);
        draw_cube(tx, 2.5f, tz, 0, 1.8f, 1.8f, 1.8f, 0xFF20C020);
    }
    for (i = 0; i < 6; ++i)
        draw_cube(-70 + i * 15, 1.5f, -70, 0, 8, 3, 6, 0xFFC0A080);
    draw_cube(30, 2, -30, 0, 12, 4, 10, 0xFFFFFF00);
    draw_cube(-50, 3, 50, 0, 14, 6, 12, 0xFFFFFFFF);
    draw_cube(30, 2, 30, 0, 12, 4, 10, 0xFF00FFFF);
}

static void draw_player(void) {
    ScePspFVector3 pos = {playerX, jumpY, playerZ};
    sceGumPushMatrix();
    sceGumTranslate(&pos);
    sceGumRotateY(playerRot);
    draw_cube(0, 1.0f, 0, 0, 0.8f, 1.2f, 0.5f, 0xFFFFFFFF);
    draw_cube(0, 1.9f, 0, 0, 0.5f, 0.5f, 0.5f, 0xFFC08040);
    draw_cube(0, 2.2f, 0, 0, 0.6f, 0.2f, 0.6f, 0xFF000000);
    draw_cube(0, 0.3f, 0, 0, 0.7f, 0.7f, 0.4f, 0xFF2020FF);
    if (weapon > 0)
        draw_cube(0.45f, 1.2f, 0.3f, 0, 0.2f, 0.2f, 0.6f, 0xFF101010);
    sceGumPopMatrix();
}

static void draw_car(const Car *car) {
    ScePspFVector3 pos = {car->x, 0, car->z};
    sceGumPushMatrix();
    sceGumTranslate(&pos);
    sceGumRotateY(car->rot);
    draw_cube(0, 0.5f, 0, 0, 2.0f, 0.8f, 4.0f, car->color);
    draw_cube(0, 1.1f, 0, 0, 1.6f, 0.6f, 2.0f, 0xFF202020);
    draw_cube(-1.0f, 0.25f, 1.2f, 0, 0.3f, 0.5f, 0.5f, 0xFF000000);
    draw_cube(1.0f, 0.25f, 1.2f, 0, 0.3f, 0.5f, 0.5f, 0xFF000000);
    draw_cube(-1.0f, 0.25f, -1.2f, 0, 0.3f, 0.5f, 0.5f, 0xFF000000);
    draw_cube(1.0f, 0.25f, -1.2f, 0, 0.3f, 0.5f, 0.5f, 0xFF000000);
    sceGumPopMatrix();
}

static void draw_enemy(const Enemy *enemy, unsigned int color) {
    if (!enemy->alive) return;
    draw_cube(enemy->x, 1.0f, enemy->z, 0, 0.8f, 1.2f, 0.5f, color);
    draw_cube(enemy->x, 1.9f, enemy->z, 0, 0.5f, 0.5f, 0.5f, 0xFFC08040);
}

static void init_enemies(void) {
    int i;
    for (i = 0; i < ENEMY_COUNT; ++i) {
        enemies[i].x = (float)(-50 + rand() % 100);
        enemies[i].z = (float)(-50 + rand() % 100);
        enemies[i].health = 60;
        enemies[i].alive = 1;
    }
    for (i = 0; i < POLICE_COUNT; ++i) {
        polices[i].x = (float)(20 + rand() % 40);
        polices[i].z = (float)(20 + rand() % 40);
        polices[i].health = 50;
        polices[i].alive = 1;
    }
}

static void damage_nearby_enemies(float range, int damage) {
    int i;
    for (i = 0; i < ENEMY_COUNT; ++i) {
        if (enemies[i].alive) {
            float dx = enemies[i].x - playerX;
            float dz = enemies[i].z - playerZ;
            if (dx * dx + dz * dz < range * range) {
                enemies[i].health -= (float)damage;
                if (enemies[i].health <= 0) {
                    enemies[i].alive = 0;
                    money += 100;
                    ++missionKills;
                }
            }
        }
    }
}

static void check_mission(void) {
    float dx, dz;
    if (missionComplete || mission < 0 || mission >= MISSION_COUNT) return;
    dx = playerX - missionTargets[mission][0];
    dz = playerZ - missionTargets[mission][1];
    switch (mission) {
        case 0:
            if (dx * dx + dz * dz < 100.0f) { money += 200; ++mission; }
            break;
        case 1:
            if (inCar && dx * dx + dz * dz < 100.0f) {
                money += 300; ++mission; wanted = 2;
            }
            break;
        case 2:
            if (wanted == 0) { money += 400; ++mission; }
            break;
        case 3:
            if (missionKills >= 5) { money += 500; ++mission; }
            break;
        case 4:
            if (dx * dx + dz * dz < 100.0f) {
                money += 1000; ++mission; wanted = 3;
            }
            break;
        case 5:
            if (dx * dx + dz * dz < 100.0f) {
                money += 2000;
                missionComplete = 1;
            }
            break;
    }
}

static void clamp_player_to_world(void) {
    if (playerX < WORLD_MIN) playerX = WORLD_MIN;
    if (playerX > WORLD_MAX_X) playerX = WORLD_MAX_X;
    if (playerZ < WORLD_MIN_Z) playerZ = WORLD_MIN_Z;
    if (playerZ > WORLD_MAX_Z) playerZ = WORLD_MAX_Z;
    if (inCar) {
        cars[currentCar].x = playerX;
        cars[currentCar].z = playerZ;
    }
}

static void update_enemies(void) {
    int i;
    for (i = 0; i < ENEMY_COUNT; ++i) {
        if (!enemies[i].alive) continue;
        float dx = playerX - enemies[i].x;
        float dz = playerZ - enemies[i].z;
        float distance = sqrtf(dx * dx + dz * dz);
        if (distance < 20.0f && distance > 1.5f) {
            enemies[i].x += dx / distance * 0.05f;
            enemies[i].z += dz / distance * 0.05f;
        } else if (distance < 1.5f && damageCooldown == 0 && !inCar) {
            health -= 10;
            damageCooldown = 30;
        }
    }
    if (wanted > 0) {
        for (i = 0; i < POLICE_COUNT; ++i) {
            if (!polices[i].alive) continue;
            float dx = playerX - polices[i].x;
            float dz = playerZ - polices[i].z;
            float distance = sqrtf(dx * dx + dz * dz);
            if (distance > 1.5f) {
                float speed = 0.08f * (1.0f + wanted * 0.2f);
                polices[i].x += dx / distance * speed;
                polices[i].z += dz / distance * speed;
            } else if (damageCooldown == 0 && !inCar) {
                health -= 15;
                damageCooldown = 30;
            }
        }
    }
}

int main(void) {
    SceCtrlData pad, oldPad;
    srand(12345);
    setup_callbacks();
    pspDebugScreenInit();
    sceCtrlSetSamplingCycle(0);
    sceCtrlSetSamplingMode(PSP_CTRL_MODE_ANALOG);
    init_cube();
    init_enemies();

    sceGuInit();
    sceGuStart(GU_DIRECT, gulist);
    sceGuDrawBuffer(GU_PSM_8888, (void *)0, 512);
    sceGuDispBuffer(480, 272, (void *)0x88000, 512);
    sceGuDepthBuffer((void *)0x110000, 512);
    sceGuOffset(2048 - 240, 2048 - 136);
    sceGuViewport(2048, 2048, 480, 272);
    sceGuDepthRange(65535, 0);
    sceGuScissor(0, 0, 480, 272);
    sceGuEnable(GU_SCISSOR_TEST);
    sceGuDepthFunc(GU_GEQUAL);
    sceGuEnable(GU_DEPTH_TEST);
    // Disable culling so all cube faces render regardless of vertex winding.
    sceGuDisable(GU_CULL_FACE);
    sceGuShadeModel(GU_FLAT);
    sceGuFinish();
    sceGuSync(0, 0);
    sceDisplayWaitVblankStart();
    sceGuDisplay(GU_TRUE);
    sceCtrlReadBufferPositive(&oldPad, 1);

    for (;;) {
        int pressed;
        float ax, ay;
        sceCtrlReadBufferPositive(&pad, 1);
        pressed = pad.Buttons & ~oldPad.Buttons;
        oldPad = pad;
        if (damageCooldown > 0) --damageCooldown;

        ax = ((int)pad.Lx - 128) / 128.0f;
        ay = ((int)pad.Ly - 128) / 128.0f;
        if (fabsf(ax) < 0.2f) ax = 0;
        if (fabsf(ay) < 0.2f) ay = 0;

        if (!inCar) {
            playerX += ax * 0.18f;
            playerZ += ay * 0.18f;
            if (ax != 0 || ay != 0) playerRot = atan2f(ax, ay);
            if ((pressed & PSP_CTRL_CROSS) && !isJumping && jumpY == 0) isJumping = 1;
            if (isJumping) {
                jumpY += 0.15f;
                if (jumpY >= 1.5f) isJumping = 0;
            } else if (jumpY > 0) {
                jumpY -= 0.15f;
                if (jumpY < 0) jumpY = 0;
            }
            if (pressed & PSP_CTRL_SQUARE) {
                float range = weapon == 0 ? 3.0f : (weapon == 1 ? 10.0f : 18.0f);
                int damage = weapon == 0 ? 20 : (weapon == 1 ? 35 : 60);
                damage_nearby_enemies(range, damage);
                for (int i = 0; i < POLICE_COUNT; ++i) {
                    if (polices[i].alive) {
                        float dx = polices[i].x - playerX;
                        float dz = polices[i].z - playerZ;
                        if (dx * dx + dz * dz < range * range) {
                            polices[i].health -= (float)damage;
                            if (polices[i].health <= 0) {
                                polices[i].alive = 0;
                                if (wanted < 5) ++wanted;
                            }
                        }
                    }
                }
                if (weapon > 0 && wanted < 5) ++wanted;
            }
            if (pressed & PSP_CTRL_RTRIGGER) {
                for (int i = 0; i < CAR_COUNT; ++i) {
                    float dx = cars[i].x - playerX;
                    float dz = cars[i].z - playerZ;
                    if (dx * dx + dz * dz < 3.5f * 3.5f) {
                        inCar = 1;
                        currentCar = i;
                        break;
                    }
                }
            }
            if (pressed & PSP_CTRL_TRIANGLE) weapon = (weapon + 1) % 3;
        } else {
            Car *car = &cars[currentCar];
            if (pad.Buttons & PSP_CTRL_UP) car->speed += 0.04f;
            if (pad.Buttons & PSP_CTRL_DOWN) car->speed -= 0.04f;
            if (pad.Buttons & PSP_CTRL_LEFT) car->rot += 0.05f;
            if (pad.Buttons & PSP_CTRL_RIGHT) car->rot -= 0.05f;
            if (ay < -0.2f) car->speed += 0.04f * (-ay);
            if (ay > 0.2f) car->speed -= 0.04f * ay;
            if (ax < -0.2f) car->rot += 0.05f * (-ax);
            if (ax > 0.2f) car->rot -= 0.05f * ax;
            if (car->speed > 1.2f) car->speed = 1.2f;
            if (car->speed < -0.6f) car->speed = -0.6f;
            car->speed *= 0.96f;
            car->x += sinf(car->rot) * car->speed;
            car->z += cosf(car->rot) * car->speed;
            playerX = car->x;
            playerZ = car->z;
            if (pressed & PSP_CTRL_RTRIGGER) {
                inCar = 0;
                playerX = car->x + cosf(car->rot) * 2.5f;
                playerZ = car->z - sinf(car->rot) * 2.5f;
            }
            if (pressed & PSP_CTRL_SQUARE) {
                damage_nearby_enemies(12.0f, 35);
                if (wanted < 5) ++wanted;
            }
        }

        clamp_player_to_world();
        update_enemies();
        if (health <= 0) {
            health = 100;
            money = money > 100 ? money - 100 : 0;
            wanted = 0;
            inCar = 0;
            playerX = 0;
            playerZ = 0;
            cars[currentCar].speed = 0;
        }
        if (wanted > 0 && rand() % 600 == 0) --wanted;
        check_mission();

        sceGuStart(GU_DIRECT, gulist);
        sceGuClearColor(0xFF8050D0);
        sceGuClearDepth(0);
        sceGuClear(GU_COLOR_BUFFER_BIT | GU_DEPTH_BUFFER_BIT);
        sceGumMatrixMode(GU_PROJECTION);
        sceGumLoadIdentity();
        sceGumPerspective(75.0f, 16.0f / 9.0f, 0.5f, 250.0f);
        sceGumMatrixMode(GU_VIEW);
        sceGumLoadIdentity();
        ScePspFVector3 eye, center, up;
        if (inCar) {
            eye.x = playerX - sinf(cars[currentCar].rot) * 8.0f;
            eye.y = 5.0f;
            eye.z = playerZ - cosf(cars[currentCar].rot) * 8.0f;
        } else {
            eye.x = playerX;
            eye.y = 5.0f;
            eye.z = playerZ + 8.0f;
        }
        center.x = playerX; center.y = 1.0f; center.z = playerZ;
        up.x = 0; up.y = 1; up.z = 0;
        sceGumLookAt(&eye, &center, &up);
        sceGumMatrixMode(GU_MODEL);
        sceGumLoadIdentity();

        draw_city();
        if (!inCar) draw_player();
        for (int i = 0; i < CAR_COUNT; ++i) draw_car(&cars[i]);
        for (int i = 0; i < ENEMY_COUNT; ++i) draw_enemy(&enemies[i], 0xFF800080);
        for (int i = 0; i < POLICE_COUNT; ++i) draw_enemy(&polices[i], 0xFF0000FF);
        if (!missionComplete && mission != 2 && mission != 3 && mission < MISSION_COUNT)
            draw_cube(missionTargets[mission][0], 3, missionTargets[mission][1],
                      0, 1, 6, 1, 0xFFFFFF00);

        sceGuFinish();
        sceGuSync(0, 0);
        sceDisplayWaitVblankStart();
        void *fb = sceGuSwapBuffers();
        pspDebugScreenSetOffset((int)fb);
        pspDebugScreenSetXY(0, 0);
        pspDebugScreenPrintf("POLYPOID GTA | HP:%d  $%d\n", health, money);
        pspDebugScreenPrintf("Wanted: ");
        for (int i = 0; i < 5; ++i) pspDebugScreenPrintf(i < wanted ? "*" : " ");
        pspDebugScreenPrintf("  Weapon:%s\n", weapon == 0 ? "Fists" :
                             (weapon == 1 ? "Pistol" : "Rifle"));
        if (missionComplete)
            pspDebugScreenPrintf("All missions complete!\n");
        else if (mission < MISSION_COUNT)
            pspDebugScreenPrintf("%s\n", missionNames[mission]);
        pspDebugScreenPrintf(inCar ? "DRIVING - R=Exit []=Attack\n" :
                                      "ON FOOT - Analog Move X=Jump []=Attack ^=Weapon\n");
        pspDebugScreenPrintf("Kills:%d\n", missionKills);
    }

    sceGuTerm();
    sceKernelExitGame();
    return 0;
}
