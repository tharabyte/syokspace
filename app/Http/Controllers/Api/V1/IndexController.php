<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\Response;

class IndexController extends Controller
{
    public function __invoke(): Response
    {
        return response('api');
    }
}
