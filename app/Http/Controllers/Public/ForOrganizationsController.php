<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use Inertia\Response;

class ForOrganizationsController extends Controller
{
    public function __invoke(): Response
    {
        return inertia('for-organizations/Index');
    }
}
