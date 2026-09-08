<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use Inertia\Response;

class HowItWorksController extends Controller
{
    public function __invoke(): Response
    {
        return inertia('how-it-works/Index');
    }
}
