<?php
namespace App\Modules\Identity\Http\Controllers;
use App\Http\Controllers\Controller;
use App\Modules\Identity\Models\User;
use App\Modules\Identity\Services\StaffProfile;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
class UserController extends Controller {
    public function index() { return User::orderBy('id')->get(); }
    public function store(Request $r) {
        $data = $r->validate([
            'name' => ['required','string','max:255'],
            'username' => ['required','string','max:255','unique:users,username'],
            'password' => ['required','string','min:4'],
            'role' => ['required', Rule::in(['super','staff'])],
            'phone' => ['nullable','string','max:32'],
        ]);
        $data['password'] = Hash::make($data['password']);
        $user = User::create($data);
        // هر پرسنلِ پنل کارتِ خودش را در صفحه‌ی «پرسنل» هم دارد
        StaffProfile::sync($user);
        return response()->json($user, 201);
    }
    public function update(Request $r, User $user) {
        $data = $r->validate([
            'name' => ['sometimes','string','max:255'],
            'username' => ['sometimes','string','max:255', Rule::unique('users','username')->ignore($user->id)],
            'password' => ['nullable','string','min:4'],
            'role' => ['sometimes', Rule::in(['super','staff'])],
            'phone' => ['nullable','string','max:32'],
        ]);
        if (!empty($data['password'])) { $data['password'] = Hash::make($data['password']); }
        else { unset($data['password']); }
        $user->update($data);
        StaffProfile::sync($user);
        return $user;
    }
    public function destroy(Request $r, User $user) {
        if ($r->user()->id === $user->id) {
            return response()->json(['message' => 'حذف حساب خودتان مجاز نیست.'], 422);
        }
        $user->delete();
        return response()->noContent();
    }
}
