<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use Inertia\Response;

class HomeController extends Controller
{
    public function __invoke(): Response
    {
        return inertia('home/Index');
    }
}
