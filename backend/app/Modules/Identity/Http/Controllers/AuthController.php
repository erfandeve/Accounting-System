<?php

namespace App\Modules\Identity\Http\Controllers;

use App\Modules\Auditing\Support\Auditor;
use App\Http\Controllers\Controller;
use App\Modules\Identity\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $data = $request->validate([
            'username' => ['required', 'string'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('username', $data['username'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            // تلاشِ ناموفق هم ثبت می‌شود (بدونِ رمز)
            Auditor::record(
                action: 'login_failed',
                entityType: 'User',
                entityId: $user?->id,
                summary: 'ورودِ ناموفق با نام کاربری «'.$data['username'].'»',
                context: ['username' => $data['username']],
            );
            throw ValidationException::withMessages([
                'username' => ['نام کاربری یا رمز عبور اشتباه است.'],
            ]);
        }

        // یک توکن تازه برای این نشست
        $token = $user->createToken('panel')->plainTextToken;

        // توکن هرگز در لاگ نمی‌نشیند
        Auditor::record(
            action: 'login',
            entityType: 'User',
            entityId: $user->id,
            summary: 'ورود به پنل: '.($user->name ?: $user->username),
            context: ['username' => $user->username, 'role' => $user->role],
        );

        return response()->json([
            'user' => $user,
            'token' => $token,
        ]);
    }

    public function me(Request $request)
    {
        return response()->json($request->user());
    }

    public function logout(Request $request)
    {
        $u = $request->user();
        Auditor::record(
            action: 'logout',
            entityType: 'User',
            entityId: $u?->id,
            summary: 'خروج از پنل: '.($u?->name ?: $u?->username),
        );
        $request->user()->currentAccessToken()->delete();

        return response()->json(['message' => 'خارج شدید.']);
    }
}
