<?php

namespace App\Modules\Identity\Models;

use App\Modules\Auditing\Concerns\Auditable;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

#[Fillable(['name', 'username', 'password', 'role', 'phone'])]
#[Hidden(['password', 'remember_token'])]
class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable, Auditable;

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
        ];
    }

    public function isSuper(): bool
    {
        return $this->role === 'super';
    }
}
